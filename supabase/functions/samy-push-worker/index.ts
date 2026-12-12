// Samy Nails: send only new customer booking push notifications to administrators.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-samy-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = "BBI5yBzML3lYvApETlPC_41Pigh4xTqgCHB5ToUS74PvU0ma4SkAWjQvmcJQ6naIFnKAVaLvFt5ffEvT9tPqpGw";
  const subject = "https://josefrani.github.io/SamyFNails/";
  if (!url || !serviceKey) {
    return new Response("Push worker service credentials are incomplete", { status: 503, headers: cors });
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: privateKey, error: vapidError } = await supabase.rpc("samy_get_vapid_private_key");
  if (vapidError || !privateKey) {
    return new Response("VAPID private key is not available in Supabase Vault", { status: 503, headers: cors });
  }
  const cronSecret = req.headers.get("x-samy-cron-secret") || "";
  const { data: authorized, error: authError } = await supabase.rpc("samy_verify_push_cron_secret", { p_secret: cronSecret });
  if (authError || authorized !== true) return new Response("Unauthorized", { status: 401, headers: cors });

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const { data: admins, error: adminsError } = await supabase.from("admin_users").select("user_id");
  if (adminsError) return new Response("Could not load administrator recipients", { status: 500, headers: cors });
  const adminIds = new Set((admins || []).map((row) => String(row.user_id)));

  const { data: events, error } = await supabase.rpc("samy_claim_push_outbox", { p_limit: 50 });
  if (error) return new Response("Could not claim push events", { status: 500, headers: cors });

  const results = [];
  for (const event of events || []) {
    if (!adminIds.has(String(event.recipient_user_id)) || !["booking_created", "booking_cancelled"].includes(event.event_type)) {
      await supabase.from("samy_push_outbox").update({
        sent_at: new Date().toISOString(), claimed_at: null,
        last_error: "Skipped: event is not an administrator booking notification.",
      }).eq("id", event.id);
      results.push({ id: event.id, sent: false, skipped: true });
      continue;
    }

    const { data: subscriptions, error: subscriptionError } = await supabase
      .from("samy_push_subscriptions").select("id,endpoint,p256dh,auth_secret")
      .eq("user_id", event.recipient_user_id);

    if (subscriptionError) {
      await supabase.from("samy_push_outbox").update({
        claimed_at: null, available_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: "Could not load administrator push subscriptions.",
      }).eq("id", event.id);
      results.push({ id: event.id, sent: false });
      continue;
    }

    if (!subscriptions || subscriptions.length === 0) {
      await supabase.from("samy_push_outbox").update({
        claimed_at: null,
        available_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: "No administrator push subscriptions are registered yet.",
      }).eq("id", event.id);
      results.push({ id: event.id, sent: false, waiting_for_subscription: true });
      continue;
    }

    let failed = false;
    for (const sub of subscriptions || []) {
      const message = {
        title: event.event_type === "booking_cancelled" ? "Turno cancelado" : "Nuevo turno confirmado",
        body: event.payload?.message || (event.event_type === "booking_cancelled" ? "Se canceló un turno." : "Una clienta confirmó un turno."),
        tag: String(event.id), renotify: false,
        data: { url: "/", booking_id: event.booking_id },
      };
      try {
        await webpush.sendNotification({
          endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_secret },
        }, JSON.stringify(message));
      } catch (pushError) {
        if (pushError?.statusCode === 404 || pushError?.statusCode === 410) {
          await supabase.from("samy_push_subscriptions").delete().eq("id", sub.id);
        } else failed = true;
      }
    }

    if (failed) {
      await supabase.from("samy_push_outbox").update({
        claimed_at: null, available_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: "One or more administrator push deliveries failed.",
      }).eq("id", event.id);
      results.push({ id: event.id, sent: false });
    } else {
      await supabase.from("samy_push_outbox").update({
        sent_at: new Date().toISOString(), claimed_at: null, last_error: null,
      }).eq("id", event.id);
      results.push({ id: event.id, sent: true, subscriptions: subscriptions?.length || 0 });
    }
  }

  return new Response(JSON.stringify({ queued: events?.length || 0, results }), {
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
