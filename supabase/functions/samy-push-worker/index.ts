// Samy Nails: send only new customer booking push notifications to administrators.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-samy-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

let cachedFcmAccessToken: { value: string; expiresAt: number } | null = null;

function base64Url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemToBytes(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function getFcmAccessToken(account: any): Promise<string> {
  if (cachedFcmAccessToken && cachedFcmAccessToken.expiresAt > Date.now() + 60000) return cachedFcmAccessToken.value;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + base64Url(JSON.stringify({
    iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const key = await crypto.subtle.importKey("pkcs8", pemToBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + base64Url(new Uint8Array(signature));
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error("Firebase OAuth token request failed: " + response.status);
  const result = await response.json();
  cachedFcmAccessToken = { value: result.access_token, expiresAt: Date.now() + result.expires_in * 1000 };
  return result.access_token;
}

async function sendFcmMessage(account: any, deviceToken: string, title: string, body: string) {
  const accessToken = await getFcmAccessToken(account);
  const response = await fetch("https://fcm.googleapis.com/v1/projects/" + account.project_id + "/messages:send", {
    method: "POST", headers: { "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token: deviceToken, data: { title, body }, android: { priority: "high" } } }),
  });
  if (!response.ok) {
    const detail = await response.text();
    if (response.status === 404 || (response.status === 400 && detail.includes("UNREGISTERED"))) return false;
    throw new Error("Firebase send failed: " + response.status + " " + detail.slice(0, 300));
  }
  return true;
}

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
    const { data: fcmDevices, error: fcmDevicesError } = await supabase
      .from("samy_fcm_tokens").select("id,fcm_token")
      .eq("user_id", event.recipient_user_id);

    if (subscriptionError) {
      await supabase.from("samy_push_outbox").update({
        claimed_at: null, available_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: "Could not load administrator push subscriptions.",
      }).eq("id", event.id);
      results.push({ id: event.id, sent: false });
      continue;
    }

    if (fcmDevicesError) {
      await supabase.from("samy_push_outbox").update({ claimed_at: null,
        available_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: "Could not load administrator Firebase tokens." }).eq("id", event.id);
      results.push({ id: event.id, sent: false });
      continue;
    }
    if ((!subscriptions || subscriptions.length === 0) && (!fcmDevices || fcmDevices.length === 0)) {
      await supabase.from("samy_push_outbox").update({ claimed_at: null,
        available_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: "No administrator push subscriptions or Firebase tokens are registered yet." }).eq("id", event.id);
      results.push({ id: event.id, sent: false, waiting_for_subscription: true });
      continue;
    }

    let failed = false;
    if (fcmDevices && fcmDevices.length > 0) {
      const accountJson = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
      if (!accountJson) failed = true;
      else {
        try {
          const account = JSON.parse(accountJson);
          const title = event.event_type === "booking_cancelled" ? "Turno cancelado" : "Nuevo turno confirmado";
          const body = event.payload?.message || (event.event_type === "booking_cancelled" ? "Se canceló un turno." : "Una clienta confirmó un turno.");
          for (const device of fcmDevices) {
            try {
              const delivered = await sendFcmMessage(account, device.fcm_token, title, body);
              if (!delivered) await supabase.from("samy_fcm_tokens").delete().eq("id", device.id);
            } catch (_sendError) { failed = true; }
          }
        } catch (_accountError) { failed = true; }
      }
    }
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
