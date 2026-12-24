(() => {
  "use strict";

  const config = window.SAMY_SUPABASE_CONFIG;
  const CUSTOMER_KEY = "samyFNailsCustomerV1";

  const CLIENT_BOOKING_KEY = "samyFNailsUpcomingBookingsV2";
  const PROMO_SETTING_ID = "promo_banner";
  let currentPromoBannerTitle = "Promoción destacada";
  const LOGO_SETTING_ID = "salon_logo";
  const ARCHIVED_CLIENTS_SETTING_ID = "archived_history_clients";
  let archivedHistoryClients = new Set();
  let showArchivedHistoryClients = false;
  const DEFAULT_LOGO_URL = "https://raw.githubusercontent.com/josefrani/SamyFNails/apk-android-build/app/src/main/assets/samyfnails-original-logo.png";

  let services = [];
  let parallelPairs = new Set();
  let selectedServices = new Set();
  let selectedSlot = "";
  let availableSlots = [];

  const $ = (selector) => document.querySelector(selector);
  const grid = $("#services-grid");
  const continueButton = $("#continue-button");
  const bookingButton = $("#book-button");
  const dateInput = $("#booking-date");

  function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function setMessage(message, kind = "") {
    const target = $("#booking-message");
    target.textContent = message;
    target.className = `booking-message ${kind}`.trim();
  }

  async function api(path, options = {}) {
    if (!config?.url || !config?.publishableKey) {
      throw new Error("No está configurada la conexión con el salón.");
    }
    const headers = {
      apikey: config.publishableKey,
      Authorization: `Bearer ${config.anonKey || config.publishableKey}`,
      ...(options.body ? { "Content-Type": "application/json" } : {})
    };
    const response = await fetch(`${config.url.replace(/\/$/, "")}${path}`, {
      method: options.method || "GET",
      headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {})
    });
    const text = await response.text();
    let payload = null;
    if (text) {
      try { payload = JSON.parse(text); } catch { payload = text; }
    }
    if (!response.ok) {
      throw new Error(payload?.message || payload?.details || payload?.hint || "No se pudo completar la operación.");
    }
    return payload;
  }

  function pairKey(a, b) {
    return [String(a), String(b)].sort().join("|");
  }

  async function loadServices() {
    const rows = await api("/rest/v1/services?select=id,name,duration_minutes,image_url&active=eq.true&order=name.asc");

    services = (rows || []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      duration: Number(row.duration_minutes) || 60,
      imageUrl: row.image_url || ""
    }));

    // Los servicios deben mostrarse aunque la consulta de paralelismos falle.
    renderServices();
    parallelPairs = new Set();
    try {
      const pairs = await api("/rest/v1/service_parallel?select=service_id,parallel_service_id");
      parallelPairs = new Set((pairs || []).map((pair) => pairKey(pair.service_id, pair.parallel_service_id)));
    } catch (error) {
      console.warn("No se pudieron cargar las relaciones de servicios paralelos:", error);
    }

    if (!services.length) {
      $("#connection-note").textContent = "Todavía no hay servicios activos para reservar.";
      return;
    }
    $("#connection-note").textContent = "Servicios del salón actualizados.";
  }

  function isParallel(a, b) {
    return String(a) === String(b) || parallelPairs.has(pairKey(a, b));
  }

  function selectedDuration() {
    const groups = [];
    for (const id of selectedServices) {
      const service = services.find((item) => item.id === id);
      if (!service) continue;
      const group = groups.find((members) => members.every((member) => isParallel(member.id, id)));
      if (group) group.push(service);
      else groups.push([service]);
    }
    const workMinutes = groups.reduce((sum, group) => sum + Math.max(...group.map((item) => item.duration)), 0);
    return workMinutes ? workMinutes + 30 : 0;
  }

  function serviceIconFor(name) {
    const value = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

    // Primero los servicios específicos para evitar que "gel" o "semi"
    // terminen mostrando el icono genérico de manicura.
    if (/pedic|\bpie(s)?\b/.test(value)) return "🦶";
    if (/soft\s?-?gel|extension(es)?|unas? esculpidas/.test(value)) return "✨";
    if (/capp|nivelacion|refuerzo|kapping/.test(value)) return "💎";
    if (/retiro|remocion|quitar|des esmal/.test(value)) return "🫧";
    if (/diseno|nail\s?art|decoracion|dibujos?/.test(value)) return "🌸";
    if (/esmaltado?\s?tradicional|tradicional/.test(value)) return "💅";
    if (/semipermanente|semi\b|manic|\bmano(s)?\b/.test(value)) return "💅";

    return "💅";
  }

  function renderServices() {
    grid.replaceChildren();
    for (const service of services) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "service-card" + (selectedServices.has(service.id) ? " selected" : "");
      card.setAttribute("aria-pressed", String(selectedServices.has(service.id)));

      const iconWrap = document.createElement("span");
      iconWrap.className = "service-icon-wrap";
      if (service.imageUrl) {
        const image = document.createElement("img");
        image.className = "service-icon-image";
        image.src = service.imageUrl;
        image.alt = "";
        image.loading = "lazy";
        image.onerror = () => {
          image.remove();
          iconWrap.textContent = serviceIconFor(service.name);
          iconWrap.classList.add("emoji-icon");
        };
        iconWrap.append(image);
      } else {
        iconWrap.textContent = serviceIconFor(service.name);
        iconWrap.classList.add("emoji-icon");
      }
      const name = document.createElement("span");
      name.className = "service-name";
      name.textContent = service.name;
      const check = document.createElement("span");
      check.className = "service-check";
      check.textContent = "✓";
      card.append(iconWrap, name, check);

      card.addEventListener("click", () => {
        if (selectedServices.has(service.id)) selectedServices.delete(service.id);
        else selectedServices.add(service.id);
        selectedSlot = "";
        renderServices();
        continueButton.disabled = selectedServices.size === 0;
        continueButton.textContent = selectedServices.size > 1 ? "Ver horarios · " + selectedServices.size + " servicios" : "Ver horarios";
      });
      grid.append(card);
    }
  }

  function renderCustomerProfile(editing = false) {
    const saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null");
    const hasProfile = Boolean(saved?.name && saved?.phone);
    const fields = $("#customer-fields");
    const greeting = $("#customer-greeting");
    const editButton = $("#customer-edit");
    if (hasProfile) {
      greeting.textContent = editing ? "" : "¡Hola, " + saved.name.split(" ")[0] + "! 💜";
      greeting.classList.toggle("hidden", editing);
      editButton.classList.toggle("hidden", editing);
      fields.classList.toggle("hidden", !editing);
    } else {
      greeting.classList.add("hidden");
      editButton.classList.add("hidden");
      fields.classList.remove("hidden");
    }
  }

  function restoreCustomer() {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null");
      if (saved) {
        $("#client-name").value = saved.name || "";
        $("#client-phone").value = saved.phone || "";
      }
      renderCustomerProfile(false);
    } catch {
      localStorage.removeItem(CUSTOMER_KEY);
    }
  }

  function saveCustomer() {
    const name = $("#client-name").value.trim();
    const phone = $("#client-phone").value.trim();
    if (!name || !phone) return;
    localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ name, phone }));
    renderCustomerProfile(false);
  }

  function clientBookingIsPast(booking) {
    const date = String(booking.bookingDate || "").slice(0, 10);
    if (!date) return true;
    if (date < localDateString()) return true;
    if (date > localDateString()) return false;
    const time = String(booking.startTime || "00:00").slice(0, 5);
    const [hours, minutes] = time.split(":").map(Number);
    const appointment = new Date();
    appointment.setHours(hours || 0, minutes || 0, 0, 0);
    return appointment <= new Date();
  }

  function clientBookingIsActive(booking) {
    return ["pendiente", "confirmado"].includes(String(booking?.status || "").toLowerCase());
  }

  function readClientBookings() {
    try {
      const stored = JSON.parse(localStorage.getItem(CLIENT_BOOKING_KEY) || "null");
      if (Array.isArray(stored)) return stored;
      if (stored && typeof stored === "object") return [stored];
    } catch {}
    // Migrar la reserva guardada por la versión anterior sin perderla.
    try {
      const legacy = JSON.parse(localStorage.getItem("samyFNailsUpcomingBookingV1") || "null");
      if (legacy && typeof legacy === "object") return [legacy];
    } catch {}
    return [];
  }

  function renderClientUpcomingBooking() {
    const card = $("#client-upcoming-card");
    if (!card) return;
    const upcoming = readClientBookings()
      .filter((booking) => clientBookingIsActive(booking) && !clientBookingIsPast(booking))
      .sort((a, b) => (String(a.bookingDate) + String(a.startTime)).localeCompare(String(b.bookingDate) + String(b.startTime)));
    localStorage.setItem(CLIENT_BOOKING_KEY, JSON.stringify(upcoming));
    const legacy = localStorage.getItem("samyFNailsUpcomingBookingV1");
    if (legacy) localStorage.removeItem("samyFNailsUpcomingBookingV1");
    const booking = upcoming[0] || null;
    const savedCustomer = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null");
    const displayName = booking?.name || savedCustomer?.name || "";
    const greeting = $("#customer-greeting");
    if (displayName) {
      greeting.textContent = "¡Hola, " + displayName.trim().split(/\s+/)[0] + "! 💜";
      greeting.classList.remove("hidden");
    } else {
      greeting.textContent = "";
      greeting.classList.add("hidden");
    }
    if (!booking) {
      card.classList.add("hidden");
      $("#services-screen .intro").classList.remove("hidden");
      $("#services-grid").classList.remove("hidden");
      $("#continue-button").classList.remove("hidden");
      $("#promo-banner").classList.remove("hidden");
      return;
    }
    $("#client-upcoming-greeting").textContent = "Tu próximo turno 💜";
    $("#client-booking-name").textContent = displayName;
    $("#client-booking-time").textContent = String(booking.startTime || "").slice(0, 5);
    $("#client-booking-date").textContent = new Date(booking.bookingDate + "T12:00:00").toLocaleDateString("es-AR", {
      weekday: "long", day: "2-digit", month: "long", year: "numeric"
    });
    $("#client-booking-services").textContent = booking.serviceLabel || "Tu turno en Samy F. Nails";
    $("#client-booking-status").textContent = booking.status === "pendiente" ? "Turno pendiente" : "Turno confirmado 💜";
    const otherBookings = upcoming.slice(1);
    const otherBookingsNote = $("#client-other-bookings");
    if (otherBookingsNote) {
      if (otherBookings.length === 1) {
        const otherDate = new Date(otherBookings[0].bookingDate + "T12:00:00").toLocaleDateString("es-AR", {
          weekday: "long", day: "numeric", month: "long"
        });
        otherBookingsNote.textContent = "También tenés otro turno para el " + otherDate + ".";
        otherBookingsNote.classList.remove("hidden");
      } else if (otherBookings.length > 1) {
        const dates = otherBookings.map((item) => new Date(item.bookingDate + "T12:00:00").toLocaleDateString("es-AR", {
          weekday: "long", day: "numeric", month: "long"
        }));
        otherBookingsNote.textContent = "También tenés otros turnos: " + dates.slice(0, -1).join(", ") + " y " + dates[dates.length - 1] + ".";
        otherBookingsNote.classList.remove("hidden");
      } else {
        otherBookingsNote.textContent = "";
        otherBookingsNote.classList.add("hidden");
      }
    }
    card.classList.remove("hidden");
    $("#services-screen .intro").classList.remove("hidden");
    $("#services-grid").classList.remove("hidden");
    $("#continue-button").classList.remove("hidden");
    $("#promo-banner").classList.remove("hidden");
  }

  async function loadClientBookingFromServer() {
    const customer = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null");
    if (!customer?.phone || !customer?.name) return;

    // Verificar individualmente cada turno local: puede haber varios y Samy
    // puede haber cancelado cualquiera de ellos desde Administración.
    const storedBookings = readClientBookings()
      .filter((booking) => booking.bookingId && clientBookingIsActive(booking) && !clientBookingIsPast(booking));
    const verifiedBookings = [];

    try {
      const checks = await Promise.all(storedBookings.map(async (localBooking) => {
        const known = await api("/rest/v1/rpc/samy_get_client_booking", {
          method: "POST",
          body: {
            p_booking_id: String(localBooking.bookingId),
            p_client_phone: customer.phone
          }
        });
        if (!known?.id || !clientBookingIsActive(known)) return null;
        return {
          ...localBooking,
          bookingId: String(known.id),
          name: known.name || localBooking.name || customer.name,
          bookingDate: known.bookingDate,
          startTime: known.startTime,
          serviceLabel: known.serviceLabel || localBooking.serviceLabel,
          status: known.status
        };
      }));
      verifiedBookings.push(...checks.filter(Boolean));

      // Recuperar también un turno activo que todavía no esté guardado en este dispositivo.
      const upcoming = await api("/rest/v1/rpc/samy_get_client_upcoming_booking", {
        method: "POST",
        body: {
          p_client_phone: customer.phone,
          p_client_name: customer.name
        }
      });
      if (upcoming?.id && clientBookingIsActive(upcoming)) {
        const id = String(upcoming.id);
        const existingIndex = verifiedBookings.findIndex((item) => String(item.bookingId) === id);
        const recovered = {
          ...(existingIndex >= 0 ? verifiedBookings[existingIndex] : {}),
          bookingId: id,
          name: upcoming.name || customer.name,
          bookingDate: upcoming.bookingDate,
          startTime: upcoming.startTime,
          serviceLabel: upcoming.serviceLabel || "Tu turno en Samy F. Nails",
          status: upcoming.status || "confirmado",
          savedAt: Date.now()
        };
        if (existingIndex >= 0) verifiedBookings[existingIndex] = recovered;
        else verifiedBookings.push(recovered);
      }

      localStorage.setItem(CLIENT_BOOKING_KEY, JSON.stringify(verifiedBookings));
      localStorage.removeItem("samyFNailsUpcomingBookingV1");
      renderClientUpcomingBooking();
    } catch (error) {
      console.warn("No se pudieron verificar los turnos guardados:", error);
      // Si no se puede confirmar el estado en el servidor, no mostrar tarjetas
      // que podrían corresponder a turnos cancelados.
      localStorage.removeItem(CLIENT_BOOKING_KEY);
      localStorage.removeItem("samyFNailsUpcomingBookingV1");
      renderClientUpcomingBooking();
    }
  }

  let weekOffset = 0;
  let bookingInProgress = false;
  function weekMonday(offset) {
    const d = new Date(); const day = d.getDay();
    d.setDate(d.getDate() + (day === 0 ? 1 : 1 - day) + offset * 7);
    d.setHours(12,0,0,0); return d;
  }
  async function loadWeek() {
    selectedSlot = ""; bookingButton.disabled = true;
    const agenda = $("#agenda"); agenda.replaceChildren();
    agenda.textContent = "Consultando horarios…";
    const monday = weekMonday(weekOffset);
    const dates = Array.from({length:6}, (_,i) => { const d=new Date(monday); d.setDate(d.getDate()+i); return d; });
    $("#week-label").textContent = dates[0].toLocaleDateString("es-AR",{day:"2-digit",month:"short"})+" – "+dates[5].toLocaleDateString("es-AR",{day:"2-digit",month:"short",year:"numeric"});
    const names = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
    agenda.replaceChildren();
    for (let i=0;i<6;i++) {
      const date=localDateString(dates[i]);
      const card=document.createElement("section"); card.className="daycard";
      const head=document.createElement("div"); head.className="dayhead";
      const name=document.createElement("strong"); name.className="dayname"; name.textContent=names[i];
      const dateText=document.createElement("span"); dateText.className="daydate"; dateText.textContent=dates[i].toLocaleDateString("es-AR",{day:"2-digit",month:"2-digit"});
      head.append(name,dateText);
      const times=document.createElement("div"); times.className="times";
      card.append(head,times); agenda.append(card);
      if (date < localDateString()) { card.classList.add("dayempty"); times.textContent="Fecha pasada"; continue; }
      try {
        const configured=await api("/rest/v1/availability_slots?select=slot_time&slot_date=eq."+date+"&active=eq.true&order=slot_time.asc");
        if (!configured || !configured.length) { card.classList.add("dayempty"); times.textContent="Sin horarios"; continue; }
        const rows=await api("/rest/v1/rpc/samy_available_slots",{method:"POST",body:{p_date:date,p_duration_minutes:selectedDuration()}});
        const slots=(rows||[]).map(row=>String(row.slot_time||row).slice(0,5));
        if (!slots.length) { card.classList.add("daybusy"); times.textContent="Turnos agotados"; continue; }
        slots.forEach(time=>{
          const button=document.createElement("button"); button.type="button"; button.className="slot"; button.textContent=time;
          button.addEventListener("click",()=>{
            if(bookingInProgress)return;
            selectedSlot=time; dateInput.value=date;
            agenda.querySelectorAll(".slot").forEach(el=>el.classList.remove("selected"));
            button.classList.add("selected");
            submitBooking();
          });
          times.append(button);
        });
      } catch(error) { card.classList.add("dayempty"); times.textContent="No se pudo consultar"; }
    }
  }

  continueButton.addEventListener("click", () => {
    if (!selectedServices.size) return;
    $("#selected-summary").textContent = services
      .filter((service) => selectedServices.has(service.id))
      .map((service) => service.name)
      .join(" · ");
    $("#services-screen").classList.add("hidden");
    $("#calendar-screen").classList.remove("hidden");
    dateInput.min = localDateString();
    dateInput.value = "";
    selectedSlot = "";
    bookingButton.disabled = true;
    setMessage("");
    weekOffset = 0;
    loadWeek();
  });

  $("#back-button").addEventListener("click", () => {
    $("#calendar-screen").classList.add("hidden");
    $("#services-screen").classList.remove("hidden");
    setMessage("");
  });

  $("#week-prev").addEventListener("click", () => { weekOffset--; loadWeek(); });
  $("#week-next").addEventListener("click", () => { weekOffset++; loadWeek(); });
  $("#client-name").addEventListener("change", saveCustomer);
  $("#client-phone").addEventListener("change", saveCustomer);
  $("#customer-edit").addEventListener("click", () => renderCustomerProfile(true));
  bookingButton.addEventListener("click", submitBooking);

  async function submitBooking() {
    if (bookingInProgress) return;
    const name = $("#client-name").value.trim();
    const phone = $("#client-phone").value.trim();
    const date = dateInput.value;
    if (!name || !phone || !date || !selectedSlot || !selectedServices.size) {
      setMessage("Completá tu nombre, teléfono, fecha y horario.");
      return;
    }

    bookingInProgress = true;
    bookingButton.disabled = true;
    saveCustomer();
    setMessage("Confirmando tu turno…");
    try {
      const result = await api("/rest/v1/rpc/samy_create_booking", {
        method: "POST",
        body: {
          p_client_name: name,
          p_client_phone: phone,
          p_booking_date: date,
          p_start_time: selectedSlot,
          p_service_ids: [...selectedServices],
          p_notes: ""
        }
      });

      const dateLabel = new Date(`${date}T12:00:00`).toLocaleDateString("es-AR", {
        weekday: "long", day: "2-digit", month: "long"
      });
      const serviceLabel = services
        .filter((service) => selectedServices.has(service.id))
        .map((service) => service.name)
        .join(" + ");
      setMessage(`¡Turno confirmado! ¡Te espero! 💜\n${serviceLabel}\n${dateLabel} · ${selectedSlot}\nA nombre de ${name}.`, "success");
      const savedBookings = readClientBookings();
      savedBookings.push({
        bookingId: String(result?.id || ""),
        name,
        bookingDate: date,
        startTime: selectedSlot,
        serviceLabel,
        status: result?.status || "confirmado",
        savedAt: Date.now()
      });
      localStorage.setItem(CLIENT_BOOKING_KEY, JSON.stringify(savedBookings));
      selectedSlot = "";
      selectedServices.clear();
      renderServices();
      continueButton.disabled = true;
      $("#calendar-screen").classList.add("hidden");
      $("#services-screen").classList.remove("hidden");
      renderClientUpcomingBooking();
    } catch (error) {
      setMessage(error.message || "No pudimos confirmar el turno. Elegí otro horario e intentá nuevamente.");
      await loadWeek();
    } finally {
      bookingInProgress = false;
      bookingButton.disabled = !selectedSlot;
    }
  }


  const ADMIN_SESSION_KEY = "samyFNailsAdminSession";
  let adminSession = null;
  let adminWeekRows = [];

  try {
    adminSession = JSON.parse(localStorage.getItem(ADMIN_SESSION_KEY) || "null");
  } catch {
    localStorage.removeItem(ADMIN_SESSION_KEY);
  }

  async function adminApi(path, options = {}, useAuth = true) {
    const headers = {
      apikey: config.publishableKey,
      ...(useAuth ? { Authorization: `Bearer ${adminSession?.access_token || config.publishableKey}` } : {}),
      ...(!useAuth ? { Authorization: `Bearer ${config.anonKey || config.publishableKey}` } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.prefer ? { Prefer: options.prefer } : {})
    };
    const response = await fetch(`${config.url.replace(/\/$/, "")}${path}`, {
      method: options.method || "GET",
      headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {})
    });
    const text = await response.text();
    let payload = null;
    if (text) {
      try { payload = JSON.parse(text); } catch { payload = text; }
    }
    if (!response.ok) throw new Error(payload?.message || payload?.msg || "No se pudo completar la operación.");
    return payload;
  }

  async function syncNativeFcmToken() {
    const nativeBridge = window.SamyNative;
    if (!nativeBridge || typeof nativeBridge.getFcmToken !== "function"
        || !adminSession?.access_token || !adminSession?.user?.id) return;
    const token = nativeBridge.getFcmToken();
    if (!token) return;
    await adminApi("/rest/v1/samy_fcm_tokens?on_conflict=fcm_token", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: {
        user_id: adminSession.user.id,
        fcm_token: token,
        platform: "android",
        device_label: "Samy Nails Android"
      }
    });
  }

  function adminMessage(text, kind = "") {
    const target = $("#admin-login-message");
    target.textContent = text;
    target.className = `booking-message ${kind}`.trim();
  }

  function adminDate(date) {
    return localDateString(date);
  }

  function mondayOf(value) {
    const date = new Date(`${value}T12:00:00`);
    const day = date.getDay();
    date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
    return date;
  }

  function escapeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  async function refreshAdminSession() {
    const refreshToken = adminSession?.refresh_token;
    if (!refreshToken) return false;
    try {
      const payload = await adminApi("/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        body: { refresh_token: refreshToken }
      }, false);
      if (!payload?.access_token || !payload?.refresh_token) return false;
      adminSession = payload;
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      console.warn("No se pudo renovar la sesión de Administración:", error);
      return false;
    }
  }

  async function verifyAdmin() {
    const userId = adminSession?.user?.id;
    if (!adminSession?.access_token || !userId) return false;
    const path = `/rest/v1/admin_users?select=user_id&user_id=eq.${encodeURIComponent(userId)}&limit=1`;
    try {
      const rows = await adminApi(path);
      return Boolean(rows?.length);
    } catch (error) {
      if (!await refreshAdminSession()) return false;
      try {
        const rows = await adminApi(path);
        return Boolean(rows?.length);
      } catch (retryError) {
        console.warn("No se pudo validar la sesión de Administración:", retryError);
        return false;
      }
    }
  }

  async function openAdminPanel() {
    $("#admin-panel").classList.remove("hidden");
    adminMessage("");
    if (await verifyAdmin()) {
      $("#admin-login").classList.add("hidden");
      $("#admin-content").classList.remove("hidden");
      await loadAdminData();
      try { await syncNativeFcmToken(); } catch (error) { console.warn("No se pudo registrar el token FCM:", error); }
    } else {
      $("#admin-login").classList.remove("hidden");
      $("#admin-content").classList.add("hidden");
    }
  }

  async function adminLogin() {
    const email = $("#admin-email").value.trim();
    const password = $("#admin-password").value;
    if (!email || !password) {
      adminMessage("Ingresá correo y contraseña.");
      return;
    }
    try {
      const payload = await adminApi("/auth/v1/token?grant_type=password", {
        method: "POST",
        body: { email, password }
      }, false);
      adminSession = payload;
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(payload));
      if (!await verifyAdmin()) {
        adminSession = null;
        localStorage.removeItem(ADMIN_SESSION_KEY);
        adminMessage("Esta cuenta no tiene permisos de administración.");
        return;
      }
      $("#admin-login").classList.add("hidden");
      $("#admin-content").classList.remove("hidden");
      adminMessage("");
      await loadAdminData();
      try { await syncNativeFcmToken(); } catch (error) { console.warn("No se pudo registrar el token FCM:", error); }
    } catch (error) {
      adminMessage(error.message || "No se pudo iniciar sesión.");
    }
  }

  async function recoverAdminPassword() {
    const email = $("#admin-email").value.trim();
    if (!email) {
      adminMessage("Ingresá tu correo para recibir el enlace de recuperación.");
      return;
    }
    try {
      await adminApi("/auth/v1/recover", { method: "POST", body: { email } }, false);
      adminMessage("Si el correo está registrado, recibirás un enlace para recuperar la contraseña.", "success");
    } catch (error) {
      adminMessage(error.message || "No se pudo enviar el enlace.");
    }
  }

  const VAPID_PUBLIC_KEY = "BBI5yBzML3lYvApETlPC_41Pigh4xTqgCHB5ToUS74PvU0ma4SkAWjQvmcJQ6naIFnKAVaLvFt5ffEvT9tPqpGw";
  function applicationServerKey(value) {
    const padding = "=".repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(base64);
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
  }

  async function enableAdminPush() {
    const button = $("#admin-push-enable");
    const message = $("#admin-push-message");
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      message.textContent = "Este navegador no admite notificaciones push. Instalá la app en Android y abrila desde su ícono.";
      return;
    }
    if (!adminSession?.access_token || !adminSession?.user?.id) { message.textContent = "Primero ingresá al panel de Samy."; return; }
    button.disabled = true;
    message.textContent = "Activando notificaciones…";
    try {
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission !== "granted") throw new Error("No se concedió permiso para mostrar notificaciones. Revisá los permisos de la app en Android.");
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(VAPID_PUBLIC_KEY) });
      const json = subscription.toJSON();
      if (!json.keys?.p256dh || !json.keys?.auth) throw new Error("El navegador no devolvió las claves de la suscripción.");
      await adminApi("/rest/v1/samy_push_subscriptions?on_conflict=endpoint", {
        method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
        body: { user_id: adminSession.user.id, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth_secret: json.keys.auth, updated_at: new Date().toISOString() }
      });
      message.textContent = "¡Notificaciones activadas en este dispositivo! Samy recibirá avisos de nuevos turnos y cancelaciones.";
      message.className = "booking-message success";
      button.textContent = "Notificaciones activadas";
    } catch (error) {
      message.textContent = error.message || "No se pudieron activar las notificaciones.";
      message.className = "booking-message";
    } finally { button.disabled = false; }
  }
  function logoutAdmin() {
    adminSession = null;
    localStorage.removeItem(ADMIN_SESSION_KEY);
    $("#admin-content").classList.add("hidden");
    $("#admin-login").classList.remove("hidden");
    $("#admin-password").value = "";
    adminMessage("Sesión cerrada.");
  }



  async function submitWaitlistEntry() {
    const name = $("#client-name").value.trim();
    const phone = $("#client-phone").value.trim();
    const message = $("#waitlist-message");
    const button = $("#waitlist-submit");
    if (!name || !phone) { message.textContent = "Completá tu nombre y teléfono para anotarte."; return; }
    if (!selectedServices.size) { message.textContent = "Volvé y elegí al menos un servicio."; return; }
    button.disabled = true; message.textContent = "Anotándote…";
    try {
      await api("/rest/v1/samy_waitlist", { method:"POST", body:{
        client_name:name, client_phone:phone,
        requested_date:$("#waitlist-date").value || null,
        preferred_time:$("#waitlist-time").value.trim(),
        service_ids:[...selectedServices],
        note:$("#waitlist-note").value.trim()
      }});
      message.textContent = "¡Listo! Samy ya tiene tu solicitud y podrá avisarte si se libera un lugar. 💜";
      message.className = "booking-message success";
      $("#waitlist-submit").classList.add("hidden");
    } catch(error) { message.textContent = error.message || "No pudimos anotarte. Intentá nuevamente."; }
    finally { button.disabled = false; }
  }
  async function loadAdminWaitlist() {
    const target=$("#admin-waitlist-items");
    target.textContent="Cargando lista de espera…";
    try {
      const rows=await adminApi("/rest/v1/samy_waitlist?select=id,client_name,client_phone,requested_date,preferred_time,service_ids,note,status,created_at&status=neq.cancelada&order=created_at.desc&limit=200");
      target.replaceChildren();
      if(!rows?.length){target.textContent="Todavía no hay personas en lista de espera.";return;}
      rows.forEach(entry=>{
        const card=document.createElement("div");card.className="admin-waitlist-card";
        const title=document.createElement("strong");title.textContent=entry.client_name+" · "+entry.status;
        const details=document.createElement("p");
        const chosen=(entry.service_ids||[]).map(id=>services.find(s=>s.id===id)?.name).filter(Boolean).join(" + ");
        details.textContent=[entry.client_phone,entry.requested_date||"Fecha flexible",entry.preferred_time||"Horario flexible",chosen,entry.note].filter(Boolean).join(" · ");
        const actions=document.createElement("div");actions.className="admin-booking-actions";
        const wa=document.createElement("a");wa.className="admin-link";wa.target="_blank";wa.rel="noopener noreferrer";
        wa.href="https://wa.me/"+String(entry.client_phone).replace(/[^0-9]/g,"");
        wa.textContent="Contactar por WhatsApp";actions.append(wa);
        [["Marcar avisada","avisada"],["Reservada","reservada"]].forEach(([label,status])=>{
          const btn=document.createElement("button");btn.type="button";btn.textContent=label;
          btn.addEventListener("click",async()=>{btn.disabled=true;try{await adminApi("/rest/v1/samy_waitlist?id=eq."+encodeURIComponent(entry.id),{method:"PATCH",body:{status}});await loadAdminWaitlist();}catch(e){alert(e.message||"No se pudo actualizar.");btn.disabled=false;}});
          actions.append(btn);
        });
        card.append(title,details,actions);target.append(card);
      });
    } catch(error) {target.textContent=error.message||"No se pudo cargar la lista de espera.";}
  }

  let adminServicePrices = {};
  let adminRevenueItems = [];
  function moneyARS(value) {
    return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(Number(value) || 0);
  }
  async function loadAdminRevenue() {
    const priceTarget = $("#admin-service-prices");
    const monthInput = $("#admin-revenue-month");
    if (!monthInput.value) monthInput.value = localDateString().slice(0,7);
    try {
      const [priceRows, itemRows, serviceRows] = await Promise.all([
        adminApi("/rest/v1/service_prices?select=service_id,price"),
        adminApi("/rest/v1/booking_service_items?select=booking_id,service_id,service_name,price"),
        adminApi("/rest/v1/services?select=id,name&order=name.asc")
      ]);
      adminServicePrices = Object.fromEntries((priceRows || []).map(row => [row.service_id, Number(row.price) || 0]));
      adminRevenueItems = itemRows || [];
      priceTarget.replaceChildren();
      (serviceRows || []).forEach(service => {
        const row = document.createElement("div"); row.className = "admin-service-price-row";
        const label = document.createElement("label"); label.textContent = service.name;
        const input = document.createElement("input"); input.type = "number"; input.min = "0"; input.step = "100"; input.inputMode = "numeric";
        input.value = String(adminServicePrices[service.id] || 0); input.setAttribute("aria-label", "Precio de " + service.name);
        const save = document.createElement("button"); save.type = "button"; save.textContent = "Guardar";
        save.addEventListener("click", async () => {
          const price = Number(input.value);
          if (!Number.isFinite(price) || price < 0) { alert("Ingresá un precio válido."); return; }
          save.disabled = true;
          try {
            await adminApi("/rest/v1/service_prices?on_conflict=service_id", {
              method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
              body: { service_id: service.id, price, updated_at: new Date().toISOString() }
            });
            adminServicePrices[service.id] = price;
            save.textContent = "Guardado";
            renderAdminRevenue();
            setTimeout(() => { save.textContent = "Guardar"; }, 1300);
          } catch (error) { alert(error.message || "No se pudo guardar el precio."); }
          finally { save.disabled = false; }
        });
        row.append(label, input, save); priceTarget.append(row);
      });
      renderAdminRevenue();
    } catch (error) {
      priceTarget.textContent = error.message || "No se pudieron cargar los precios.";
      $("#admin-revenue-summary").textContent = "No se pudieron cargar los ingresos.";
    }
  }
  function renderAdminRevenue() {
    const month = $("#admin-revenue-month")?.value || localDateString().slice(0,7);
    const monthBookings = (cachedAdminBookings || []).filter(b => String(b.booking_date).slice(0,7) === month);
    const itemsByBooking = new Map();
    adminRevenueItems.forEach(item => {
      if (!itemsByBooking.has(item.booking_id)) itemsByBooking.set(item.booking_id, []);
      itemsByBooking.get(item.booking_id).push(item);
    });
    let realized = 0, projected = 0, realizedCount = 0, projectedCount = 0;
    const serviceCounts = new Map(), dayCounts = new Map(), hourCounts = new Map();
    monthBookings.forEach(booking => {
      const items = itemsByBooking.get(booking.id) || [];
      const amount = items.reduce((sum,item) => {
        const price = Number(item.price) || 0;
        return sum + (price || (booking.status === "confirmado" && String(booking.booking_date) >= localDateString() ? (adminServicePrices[item.service_id] || 0) : 0));
      }, 0);
      if (booking.status === "realizado") { realized += amount; realizedCount++; }
      if (booking.status === "confirmado" && String(booking.booking_date) >= localDateString()) { projected += amount; projectedCount++; }
      if (["realizado","confirmado"].includes(booking.status)) {
        items.forEach(item => serviceCounts.set(item.service_name, (serviceCounts.get(item.service_name) || 0) + 1));
        const day = new Date(String(booking.booking_date)+"T12:00:00").toLocaleDateString("es-AR",{weekday:"long"});
        dayCounts.set(day,(dayCounts.get(day)||0)+1);
        const hour = String(booking.start_time).slice(0,2)+":00";
        hourCounts.set(hour,(hourCounts.get(hour)||0)+1);
      }
    });
    const summary=$("#admin-revenue-summary"); summary.replaceChildren();
    const cards=document.createElement("div"); cards.className="admin-revenue-cards";
    [[ "Ingresos realizados",moneyARS(realized)],["Proyección confirmada",moneyARS(projected)],["Servicios realizados",String(realizedCount)],["Turnos futuros confirmados",String(projectedCount)]].forEach(([label,value])=>{
      const card=document.createElement("div"); card.className="admin-revenue-card";
      const strong=document.createElement("strong"); strong.textContent=value;
      const caption=document.createElement("span"); caption.textContent=label;
      card.append(strong,caption); cards.append(card);
    });
    summary.append(cards);
    const stats=$("#admin-revenue-stats"); stats.replaceChildren();
    const best=[...serviceCounts.entries()].sort((a,b)=>b[1]-a[1])[0];
    const busyDay=[...dayCounts.entries()].sort((a,b)=>b[1]-a[1])[0];
    const busyHour=[...hourCounts.entries()].sort((a,b)=>b[1]-a[1])[0];
    const p=document.createElement("p");
    p.textContent="Más solicitado: "+(best ? best[0]+" ("+best[1]+")" : "sin datos")+
      " · Día más activo: "+(busyDay ? busyDay[0] : "sin datos")+
      " · Franja más activa: "+(busyHour ? busyHour[0] : "sin datos");
    stats.append(p);
  }

  async function loadAdminData() {
    await loadServices();
    const value = $("#admin-week").value || localDateString();
    $("#admin-week").value = value;
    await Promise.all([
      loadAdminServices(), loadAdminWeek(), loadAdminBookings(), loadAdminRevenue(), loadAdminWaitlist(),
      loadAdminGallery("promotions"), loadAdminGallery("works")
    ]);
    loadPromotion().catch(() => {});
  }



  async function loadSalonLogo() {
    const logo = $("#salon-logo");
    logo.style.visibility = "hidden";
    logo.style.display = "block";
    let url = DEFAULT_LOGO_URL;
    try {
      const rows = await api("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(LOGO_SETTING_ID));
      url = rows?.[0]?.value?.url || DEFAULT_LOGO_URL;
    } catch (_) {
      // If settings are temporarily unavailable, show the current built-in logo.
    }
    const revealLogo = (source) => {
      const preload = new Image();
      preload.onload = () => {
        logo.src = source;
        logo.style.visibility = "visible";
      };
      preload.onerror = () => {
        if (source !== DEFAULT_LOGO_URL) revealLogo(DEFAULT_LOGO_URL);
        else logo.style.display = "none";
      };
      preload.src = source;
    };
    revealLogo(url);
  }

  async function uploadSalonLogo() {
    const input = $("#admin-logo-file");
    const file = input.files?.[0];
    const message = $("#admin-logo-message");
    if (!file) { message.textContent = "Elegí primero el archivo del logo."; return; }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      message.textContent = "Usá JPG, PNG o WEBP de hasta 5 MB."; return;
    }
    const button = $("#admin-logo-upload");
    button.disabled = true; message.textContent = "Subiendo logo…";
    try {
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = "logo-" + Date.now() + "." + extension;
      const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions/" + path, {
        method: "POST",
        headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type, "x-upsert": "false" },
        body: file
      });
      if (!response.ok) throw new Error(await response.text() || "No se pudo subir el logo.");
      const publicUrl = config.url.replace(/\/$/, "") + "/storage/v1/object/public/samy-promotions/" + path;
      await adminApi("/rest/v1/settings?on_conflict=id", {
        method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
        body: { id: LOGO_SETTING_ID, value: { url: publicUrl, path } }
      });
      await loadSalonLogo();
      message.textContent = "Logo actualizado en la página.";
      input.value = "";
    } catch (error) { message.textContent = error.message || "No se pudo cambiar el logo."; }
    finally { button.disabled = false; }
  }

  async function resetSalonLogo() {
    const message = $("#admin-logo-message");
    const button = $("#admin-logo-remove");
    button.disabled = true; message.textContent = "Restaurando logo original…";
    try {
      const rows = await adminApi("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(LOGO_SETTING_ID));
      const path = rows?.[0]?.value?.path;
      if (path) {
        const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions", {
          method: "DELETE",
          headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: [path] })
        });
        if (!response.ok) throw new Error(await response.text() || "No se pudo borrar el logo anterior.");
      }
      await adminApi("/rest/v1/settings?id=eq." + encodeURIComponent(LOGO_SETTING_ID), { method: "DELETE" });
      await loadSalonLogo();
      message.textContent = "Se restauró el logo original.";
    } catch (error) { message.textContent = error.message || "No se pudo restaurar el logo."; }
    finally { button.disabled = false; }
  }

  async function loadPromotion() {
    const rows = await api("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(PROMO_SETTING_ID));
    const url = rows?.[0]?.value?.url;
    currentPromoBannerTitle = rows?.[0]?.value?.title || "Promoción destacada";
    const titleInput = $("#admin-promo-title");
    if (titleInput && !titleInput.value) titleInput.value = currentPromoBannerTitle;
    const banner = $("#promo-banner");
    if (url) {
      $("#promo-image").src = url;
      banner.classList.remove("hidden");
    } else {
      $("#promo-image").removeAttribute("src");
      banner.classList.add("hidden");
    }
  }

  async function uploadPromotion() {
    const input = $("#admin-promo-file");
    const file = input.files?.[0];
    const message = $("#admin-promo-message");
    if (!file) { message.textContent = "Elegí primero una imagen."; return; }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      message.textContent = "Usá JPG, PNG o WEBP de hasta 5 MB."; return;
    }
    const button = $("#admin-promo-upload");
    button.disabled = true; message.textContent = "Subiendo imagen…";
    try {
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = "promo-" + Date.now() + "." + extension;
      const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions/" + path, {
        method: "POST",
        headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type, "x-upsert": "false" },
        body: file
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || "No se pudo subir la imagen.");
      }
      const publicUrl = config.url.replace(/\/$/, "") + "/storage/v1/object/public/samy-promotions/" + path;
      await adminApi("/rest/v1/settings?on_conflict=id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: { id: PROMO_SETTING_ID, value: { title: ($("#admin-promo-title")?.value || "").trim() || "Promoción destacada", url: publicUrl, path } }
      });
      currentPromoBannerTitle = ($("#admin-promo-title")?.value || "").trim() || "Promoción destacada";
      await loadPromotion();
      message.textContent = "Promoción publicada en la página.";
      input.value = "";
    } catch (error) {
      message.textContent = error.message || "No se pudo publicar la promoción.";
    } finally { button.disabled = false; }
  }

  async function removePromotion() {
    const message = $("#admin-promo-message");
    const button = $("#admin-promo-remove");
    button.disabled = true; message.textContent = "Quitando promoción…";
    try {
      const rows = await adminApi("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(PROMO_SETTING_ID));
      const path = rows?.[0]?.value?.path;
      if (path) {
        const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions", {
          method: "DELETE",
          headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: [path] })
        });
        if (!response.ok) throw new Error(await response.text() || "No se pudo borrar la imagen.");
      }
      await adminApi("/rest/v1/settings?id=eq." + encodeURIComponent(PROMO_SETTING_ID), { method: "DELETE" });
      await loadPromotion();
      message.textContent = "Promoción quitada.";
    } catch (error) {
      message.textContent = error.message || "No se pudo quitar la promoción.";
    } finally { button.disabled = false; }
  }


  const GALLERY_CONFIG = {
    promotions: { settingId: "promotions_gallery", section: "#promotions-gallery-section", publicTarget: "#promotions-gallery", editor: "#admin-promotions-gallery-editor", input: "#admin-promotions-gallery-files", upload: "#admin-promotions-gallery-upload", message: "#admin-promotions-gallery-message", prefix: "gallery-promo-", title: "promociones" },
    works: { settingId: "work_gallery", section: "#work-gallery-section", publicTarget: "#work-gallery", editor: "#admin-work-gallery-editor", input: "#admin-work-gallery-files", upload: "#admin-work-gallery-upload", message: "#admin-work-gallery-message", prefix: "gallery-work-", title: "trabajos" }
  };

  async function readGalleryItems(kind, admin = false) {
    const cfg = GALLERY_CONFIG[kind];
    const request = admin ? adminApi : api;
    const rows = await request("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(cfg.settingId));
    return Array.isArray(rows?.[0]?.value?.items) ? rows[0].value.items : [];
  }

  async function readWorkAlbums(admin = false) {
    const items = await readGalleryItems("works", admin);
    if (!items.length || items[0]?.photos) return items;
    const legacy = items.filter(item => item?.url);
    return legacy.length ? [{ id: "legacy-work-album", title: "Mis trabajos", cover: legacy[0], photos: legacy }] : [];
  }

  async function readPromotionAlbums(admin = false) {
    const items = await readGalleryItems("promotions", admin);
    if (!items.length || items[0]?.photos) return items;
    // Las imágenes publicadas anteriormente se conservan como promociones individuales.
    return items.filter(item => item?.url).map((photo, index) => ({
      id: "legacy-promo-" + index,
      title: "Promoción " + (index + 1),
      cover: photo,
      photos: []
    }));
  }

  async function saveGalleryAlbums(kind, albums) {
    const cfg = GALLERY_CONFIG[kind];
    await adminApi("/rest/v1/settings?on_conflict=id", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { id: cfg.settingId, value: { items: albums } }
    });
  }

  let workAlbumModal = null;
  let workAlbumPhotos = [];
  let workAlbumIndex = 0;
  let activeAlbumTitle = "";

  function ensureWorkAlbumModal() {
    if (workAlbumModal) return workAlbumModal;
    const modal = document.createElement("div");
    modal.className = "work-album-modal hidden";
    modal.innerHTML = '<div class="work-album-dialog" role="dialog" aria-modal="true" aria-label="Galería de fotos"><button class="work-album-close" type="button" aria-label="Cerrar">×</button><button class="work-album-prev" type="button" aria-label="Foto anterior">‹</button><img class="work-album-image" alt="Foto de Samy F. Nails"><button class="work-album-next" type="button" aria-label="Foto siguiente">›</button><p class="work-album-counter"></p><p class="work-album-title"></p></div>';
    document.body.append(modal);
    modal.addEventListener("click", event => { if (event.target === modal || event.target.closest(".work-album-close")) modal.classList.add("hidden"); });
    modal.querySelector(".work-album-prev").addEventListener("click", () => showWorkAlbumPhoto(workAlbumIndex - 1));
    modal.querySelector(".work-album-next").addEventListener("click", () => showWorkAlbumPhoto(workAlbumIndex + 1));
    document.addEventListener("keydown", event => {
      if (modal.classList.contains("hidden")) return;
      if (event.key === "Escape") modal.classList.add("hidden");
      if (event.key === "ArrowLeft") showWorkAlbumPhoto(workAlbumIndex - 1);
      if (event.key === "ArrowRight") showWorkAlbumPhoto(workAlbumIndex + 1);
    });
    let touchX = 0;
    modal.addEventListener("touchstart", event => { touchX = event.changedTouches[0]?.clientX || 0; }, {passive:true});
    modal.addEventListener("touchend", event => {
      const delta = (event.changedTouches[0]?.clientX || touchX) - touchX;
      if (Math.abs(delta) > 45) showWorkAlbumPhoto(workAlbumIndex + (delta < 0 ? 1 : -1));
    }, {passive:true});
    workAlbumModal = modal;
    return modal;
  }

  function showWorkAlbumPhoto(index) {
    if (!workAlbumPhotos.length) return;
    workAlbumIndex = (index + workAlbumPhotos.length) % workAlbumPhotos.length;
    const modal = ensureWorkAlbumModal();
    modal.querySelector(".work-album-image").src = workAlbumPhotos[workAlbumIndex].url;
    modal.querySelector(".work-album-counter").textContent = (workAlbumIndex + 1) + " / " + workAlbumPhotos.length;
    modal.querySelector(".work-album-title").textContent = activeAlbumTitle;
    modal.querySelector(".work-album-prev").hidden = workAlbumPhotos.length < 2;
    modal.querySelector(".work-album-next").hidden = workAlbumPhotos.length < 2;
  }

  function openWorkAlbum(album, kind = "works") {
    const photos = (album.photos || []).filter(photo => photo?.url);
    workAlbumPhotos = album.cover?.url ? [album.cover, ...photos.filter(photo => photo.url !== album.cover.url)] : photos;
    if (!workAlbumPhotos.length) return;
    activeAlbumTitle = album.title || (kind === "promotions" ? "Promoción" : "Mis trabajos");
    showWorkAlbumPhoto(0);
    ensureWorkAlbumModal().classList.remove("hidden");
  }

  async function loadPublicGallery(kind) {
    const cfg = GALLERY_CONFIG[kind];
    const section = $(cfg.section);
    const target = $(cfg.publicTarget);
    target.replaceChildren();
    const albums = kind === "works" ? await readWorkAlbums() : await readPromotionAlbums();
    albums.forEach(album => {
      const cover = album.cover?.url || album.photos?.find(photo => photo?.url)?.url;
      if (!cover) return;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "work-album-card";
      const image = document.createElement("img");
      image.src = cover;
      image.alt = "Portada de " + (album.title || cfg.title);
      image.loading = "lazy";
      const caption = document.createElement("span");
      caption.className = "work-album-caption";
      const title = document.createElement("strong");
      title.textContent = album.title || (kind === "promotions" ? "Promoción" : "Mis trabajos");
      const count = document.createElement("small");
      const total = (album.photos || []).filter(photo => photo?.url).length + (album.cover?.url ? 1 : 0);
      count.textContent = total + (total === 1 ? " foto" : " fotos");
      caption.append(title, count);
      card.append(image, caption);
      card.addEventListener("click", () => openWorkAlbum(album, kind));
      target.append(card);
    });
    section.classList.toggle("hidden", !target.childElementCount);
  }

  async function uploadWorkPhotoFiles(files, kind = "works") {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!files.length) throw new Error("Elegí una o más fotos.");
    if (files.some(file => !allowed.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      throw new Error("Cada imagen debe ser JPG, PNG o WEBP de hasta 5 MB.");
    }
    const uploaded = [];
    for (const file of files) {
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const prefix = GALLERY_CONFIG[kind].prefix;
      const path = prefix + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + extension;
      const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions/" + path, {
        method: "POST",
        headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type, "x-upsert": "false" },
        body: file
      });
      if (!response.ok) throw new Error(await response.text() || "No se pudo subir una de las imágenes.");
      uploaded.push({ path, url: config.url.replace(/\/$/, "") + "/storage/v1/object/public/samy-promotions/" + path });
    }
    return uploaded;
  }

  async function deleteGalleryFiles(paths) {
    const unique = [...new Set((paths || []).filter(Boolean))];
    if (!unique.length) return;
    const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions", {
      method: "DELETE",
      headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: unique })
    });
    if (!response.ok) throw new Error(await response.text() || "No se pudieron borrar todas las imágenes.");
  }

  async function loadAdminGallery(kind) {
    const cfg = GALLERY_CONFIG[kind];
    const target = $(cfg.editor);
    target.replaceChildren();
    const albums = kind === "works" ? await readWorkAlbums(true) : await readPromotionAlbums(true);
    if (!albums.length) {
      const empty = document.createElement("p");
      empty.className = "field-hint";
      empty.textContent = "Todavía no hay " + cfg.title + " publicados.";
      target.append(empty);
      return;
    }
    albums.forEach(album => {
      const card = document.createElement("div");
      card.className = "admin-gallery-item admin-work-album-item";
      const heading = document.createElement("strong");
      heading.textContent = album.title || (kind === "promotions" ? "Promoción" : "Mis trabajos");
      const titleEditor = document.createElement("input");
      titleEditor.type = "text";
      titleEditor.maxLength = 80;
      titleEditor.value = heading.textContent;
      titleEditor.setAttribute("aria-label", "Nombre de la publicación");
      const saveTitle = document.createElement("button");
      saveTitle.type = "button";
      saveTitle.textContent = "Guardar nombre";
      saveTitle.addEventListener("click", async () => {
        const nextTitle = titleEditor.value.trim();
        const message = $(cfg.message);
        if (!nextTitle) { message.textContent = "El nombre no puede quedar vacío."; return; }
        saveTitle.disabled = true;
        try {
          const current = kind === "works" ? await readWorkAlbums(true) : await readPromotionAlbums(true);
          await saveGalleryAlbums(kind, current.map(item => item.id === album.id ? { ...item, title: nextTitle } : item));
          await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
          message.textContent = "Nombre actualizado.";
        } catch (error) { message.textContent = error.message || "No se pudo cambiar el nombre."; saveTitle.disabled = false; }
      });
      const photos = (album.photos || []).filter(photo => photo?.url);
      const allPhotos = album.cover?.url ? [album.cover, ...photos.filter(photo => photo.url !== album.cover.url)] : photos;
      const cover = document.createElement("img");
      cover.className = "admin-album-cover";
      const coverUrl = album.cover?.url || allPhotos[0]?.url || "";
      if (coverUrl) cover.src = coverUrl;
      cover.alt = "Portada de " + heading.textContent;
      cover.hidden = !coverUrl;
      const count = document.createElement("small");
      count.textContent = allPhotos.length + (allPhotos.length === 1 ? " foto" : " fotos");
      const addLabel = document.createElement("label");
      addLabel.className = "work-album-add-label";
      addLabel.textContent = "Agregar fotos a esta publicación";
      const addInput = document.createElement("input");
      addInput.type = "file"; addInput.accept = "image/jpeg,image/png,image/webp"; addInput.multiple = true;
      const addButton = document.createElement("button");
      addButton.type = "button"; addButton.textContent = "Agregar fotos";
      addLabel.append(addInput);
      addButton.addEventListener("click", async () => {
        const selected = [...(addInput.files || [])];
        const message = $(cfg.message);
        if (!selected.length) { message.textContent = "Elegí una o más fotos para agregar."; return; }
        addButton.disabled = true; message.textContent = "Agregando fotos…";
        let uploaded = [];
        try {
          uploaded = await uploadWorkPhotoFiles(selected, kind);
          const current = kind === "works" ? await readWorkAlbums(true) : await readPromotionAlbums(true);
          const updated = current.map(item => item.id === album.id ? { ...item, photos: [...(item.photos || []), ...uploaded] } : item);
          await saveGalleryAlbums(kind, updated);
          await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
          message.textContent = uploaded.length + (uploaded.length === 1 ? " foto agregada." : " fotos agregadas.");
        } catch (error) {
          if (uploaded.length) deleteGalleryFiles(uploaded.map(item => item.path)).catch(() => {});
          message.textContent = error.message || "No se pudieron agregar las fotos.";
          addButton.disabled = false;
        }
      });

      const photoList = document.createElement("div");
      photoList.className = "work-album-photo-list";
      allPhotos.forEach((photo, photoIndex) => {
        const item = document.createElement("div");
        item.className = "work-album-photo-item";
        const thumb = document.createElement("img");
        thumb.src = photo.url; thumb.alt = "Foto " + (photoIndex + 1) + " de " + heading.textContent;
        const removePhoto = document.createElement("button");
        removePhoto.type = "button"; removePhoto.textContent = photoIndex === 0 && album.cover?.url ? "Quitar portada" : "Quitar foto";
        removePhoto.addEventListener("click", async () => {
          removePhoto.disabled = true;
          const message = $(cfg.message); message.textContent = "Quitando foto…";
          try {
            const current = kind === "works" ? await readWorkAlbums(true) : await readPromotionAlbums(true);
            const updated = current.map(item => {
              if (item.id !== album.id) return item;
              if (item.cover?.url === photo.url) {
                const remainingPhotos = (item.photos || []).filter(entry => entry.url !== photo.url);
                return { ...item, cover: remainingPhotos.shift() || null, photos: remainingPhotos };
              }
              return { ...item, photos: (item.photos || []).filter(entry => entry.url !== photo.url) };
            });
            await saveGalleryAlbums(kind, updated);
            await deleteGalleryFiles([photo.path]);
            await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
            message.textContent = "Foto quitada.";
          } catch (error) { message.textContent = error.message || "No se pudo quitar la foto."; removePhoto.disabled = false; }
        });
        item.append(thumb, removePhoto); photoList.append(item);
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = kind === "promotions" ? "Eliminar promoción completa" : "Eliminar álbum completo";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        const message = $(cfg.message); message.textContent = "Eliminando publicación…";
        try {
          const current = kind === "works" ? await readWorkAlbums(true) : await readPromotionAlbums(true);
          await saveGalleryAlbums(kind, current.filter(item => item.id !== album.id));
          await deleteGalleryFiles(allPhotos.map(photo => photo.path));
          await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
          message.textContent = "Publicación eliminada.";
        } catch (error) { message.textContent = error.message || "No se pudo eliminar la publicación."; remove.disabled = false; }
      });
      card.append(heading, titleEditor, saveTitle, cover, count, addLabel, addButton, photoList, remove);
      target.append(card);
    });
  }

  async function uploadNamedGalleryAlbum(kind) {
    const cfg = GALLERY_CONFIG[kind];
    const titleInput = $(kind === "works" ? "#admin-work-gallery-title" : "#admin-promotions-gallery-title");
    const coverInput = $(kind === "works" ? "#admin-work-gallery-cover" : "#admin-promotions-gallery-cover");
    const photosInput = $(cfg.input);
    const button = $(cfg.upload);
    const message = $(cfg.message);
    const title = titleInput.value.trim();
    const coverFile = coverInput.files?.[0];
    const files = [...(photosInput.files || [])];
    const selected = [coverFile, ...files].filter(Boolean);
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!title) { message.textContent = "Escribí un nombre para la publicación."; return; }
    if (!coverFile) { message.textContent = "Elegí una foto de portada."; return; }
    if (selected.some(file => !allowed.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      message.textContent = "Cada imagen debe ser JPG, PNG o WEBP de hasta 5 MB."; return;
    }
    button.disabled = true; message.textContent = "Publicando…";
    let uploaded = [];
    try {
      const cover = (await uploadWorkPhotoFiles([coverFile], kind))[0]; uploaded.push(cover);
      const photos = files.length ? await uploadWorkPhotoFiles(files, kind) : [];
      uploaded.push(...photos);
      const current = kind === "works" ? await readWorkAlbums(true) : await readPromotionAlbums(true);
      current.unshift({ id: kind + "-" + Date.now(), title, cover, photos });
      await saveGalleryAlbums(kind, current);
      titleInput.value = ""; coverInput.value = ""; photosInput.value = "";
      await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
      message.textContent = "Publicado correctamente.";
    } catch (error) {
      message.textContent = error.message || "No se pudo publicar.";
      if (uploaded.length) deleteGalleryFiles(uploaded.map(item => item.path)).catch(() => {});
    } finally { button.disabled = false; }
  }

  async function uploadWorkAlbum() { return uploadNamedGalleryAlbum("works"); }
  async function uploadPromotionAlbum() { return uploadNamedGalleryAlbum("promotions"); }

  async function loadAdminServices() {
    const rows = await adminApi("/rest/v1/services?select=id,name,duration_minutes,active,image_path,image_url&order=name.asc");
    const target = $("#admin-services-editor");
    target.replaceChildren();
    renderAdminManualServices((rows || []).filter((service) => service.active));
    (rows || []).forEach((service) => {
      const row = document.createElement("div");
      row.className = "admin-service-row";
      const name = document.createElement("input");
      name.type = "text";
      name.maxLength = 100;
      name.value = service.name;
      name.setAttribute("aria-label", "Nombre del servicio");
      const duration = document.createElement("input");
      duration.type = "number";
      duration.min = "15";
      duration.max = "480";
      duration.step = "15";
      duration.value = String(service.duration_minutes);
      duration.setAttribute("aria-label", "Duración en minutos");
      const activeLabel = document.createElement("label");
      activeLabel.className = "admin-service-active";
      const active = document.createElement("input");
      active.type = "checkbox";
      active.checked = Boolean(service.active);
      activeLabel.append(active, document.createTextNode("Activo"));
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = "Guardar";
      save.addEventListener("click", async () => {
        const serviceName = name.value.trim();
        const minutes = Number(duration.value);
        if (!serviceName || !Number.isInteger(minutes) || minutes < 15 || minutes > 480) {
          alert("Ingresá un nombre y una duración entre 15 y 480 minutos.");
          return;
        }
        save.disabled = true;
        try {
          await adminApi(`/rest/v1/services?id=eq.${encodeURIComponent(service.id)}`, {
            method: "PATCH", body: { name: serviceName, duration_minutes: minutes, active: active.checked }
          });
          save.textContent = "Guardado";
          await loadServices();
          setTimeout(() => { save.textContent = "Guardar"; }, 1400);
        } catch (error) {
          alert(error.message || "No se pudo guardar el servicio.");
        } finally {
          save.disabled = false;
        }
      });
      const photo = document.createElement("input");
      photo.type = "file";
      photo.accept = "image/jpeg,image/png,image/webp";
      photo.className = "admin-service-photo-file";
      photo.setAttribute("aria-label", "Foto del servicio");
      const upload = document.createElement("button");
      upload.type = "button";
      upload.textContent = service.image_url ? "Cambiar foto" : "Subir foto";
      upload.addEventListener("click", async () => {
        const file = photo.files && photo.files[0];
        if (!file) { alert("Elegí una foto primero."); return; }
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) { alert("Usá JPG, PNG o WEBP de hasta 5 MB."); return; }
        upload.disabled = true;
        try {
          const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
          const path = "service-" + service.id + "-" + Date.now() + "." + ext;
          const response = await fetch(config.url + "/storage/v1/object/samy-service-images/" + path, { method: "POST", headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type }, body: file });
          if (!response.ok) throw new Error(await response.text() || "No se pudo subir la foto.");
          const url = config.url + "/storage/v1/object/public/samy-service-images/" + path;
          await adminApi("/rest/v1/services?id=eq." + encodeURIComponent(service.id), { method: "PATCH", body: { image_url: url, image_path: path } });
          if (service.image_path) fetch(config.url + "/storage/v1/object/samy-service-images", { method: "DELETE", headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [service.image_path] }) }).catch(() => {});
          await Promise.all([loadAdminServices(), loadServices()]);
        } catch (error) { alert(error.message || "No se pudo guardar la foto."); }
        finally { upload.disabled = false; }
      });
      row.append(name, duration, activeLabel, save, photo, upload);
      target.append(row);
    });
  }

  async function createAdminService() {
    const name = $("#admin-new-service-name").value.trim();
    const duration = Number($("#admin-new-service-duration").value);
    const message = $("#admin-services-message");
    if (!name || !Number.isInteger(duration) || duration < 15 || duration > 480) {
      message.textContent = "Ingresá un nombre y una duración entre 15 y 480 minutos.";
      return;
    }
    const button = $("#admin-add-service");
    button.disabled = true;
    message.textContent = "Agregando servicio…";
    try {
      await adminApi("/rest/v1/services", {
        method: "POST",
        body: { name, duration_minutes: duration, active: true }
      });
      $("#admin-new-service-name").value = "";
      $("#admin-new-service-duration").value = "60";
      await Promise.all([loadAdminServices(), loadServices()]);
      message.textContent = "Servicio agregado y visible para las clientas.";
      message.className = "booking-message success";
    } catch (error) {
      message.textContent = error.message || "No se pudo agregar el servicio.";
    } finally {
      button.disabled = false;
    }
  }

  let adminManualSelectedServices = new Set();
  let adminManualSlotsRequest = 0;

  function adminManualDuration() {
    const groups = [];
    for (const id of adminManualSelectedServices) {
      const service = services.find((item) => item.id === id);
      if (!service) continue;
      const group = groups.find((members) => members.every((member) => isParallel(member.id, id)));
      if (group) group.push(service);
      else groups.push([service]);
    }
    const workMinutes = groups.reduce((sum, group) => sum + Math.max(...group.map((item) => item.duration)), 0);
    return workMinutes ? workMinutes + 30 : 0;
  }

  function renderAdminManualServices(activeServices) {
    const target = $("#admin-manual-services");
    target.replaceChildren();
    adminManualSelectedServices = new Set();
    if (!activeServices.length) {
      target.textContent = "No hay servicios activos.";
      $("#admin-manual-duration").textContent = "Activá al menos un servicio para cargar turnos.";
      return;
    }
    activeServices.forEach((service) => {
      const label = document.createElement("label");
      label.className = "admin-manual-service";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(service.id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) adminManualSelectedServices.add(String(service.id));
        else adminManualSelectedServices.delete(String(service.id));
        const duration = adminManualDuration();
        $("#admin-manual-duration").textContent = duration
          ? "Duración del turno: " + duration + " minutos (incluye el margen del salón)."
          : "Elegí uno o más servicios.";
        loadAdminManualSlots().catch((error) => {
          $("#admin-manual-message").textContent = error.message || "No se pudieron consultar los horarios.";
        });
      });
      const name = document.createElement("span");
      name.textContent = service.name;
      label.append(checkbox, name);
      target.append(label);
    });
    $("#admin-manual-duration").textContent = "Elegí uno o más servicios.";
  }

  async function loadAdminManualSlots() {
    const requestId = ++adminManualSlotsRequest;
    const select = $("#admin-manual-time");
    const message = $("#admin-manual-message");
    const date = $("#admin-manual-date").value;
    const duration = adminManualDuration();
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    if (!date || !duration) {
      placeholder.textContent = "Elegí fecha y servicio";
      select.append(placeholder);
      return;
    }
    placeholder.textContent = "Consultando horarios…";
    select.append(placeholder);
    try {
      const rows = await adminApi("/rest/v1/rpc/samy_available_slots", {
        method: "POST",
        body: { p_date: date, p_duration_minutes: duration }
      });
      if (requestId !== adminManualSlotsRequest) return;
      select.replaceChildren();
      const first = document.createElement("option");
      first.value = "";
      first.textContent = rows?.length ? "Elegí un horario" : "No hay horarios disponibles";
      select.append(first);
      (rows || []).forEach((row) => {
        const option = document.createElement("option");
        option.value = String(row.slot_time).slice(0, 5);
        option.textContent = option.value;
        select.append(option);
      });
      if (message && rows?.length) {
        message.textContent = "";
        message.className = "booking-message";
      }
    } catch (error) {
      if (requestId !== adminManualSlotsRequest) return;
      select.replaceChildren();
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No se pudieron cargar los horarios";
      select.append(option);
      throw error;
    }
  }

  async function createManualBooking() {
    const name = $("#admin-manual-name").value.trim();
    const phone = $("#admin-manual-phone").value.trim();
    const date = $("#admin-manual-date").value;
    const time = $("#admin-manual-time").value;
    const serviceIds = [...adminManualSelectedServices];
    const message = $("#admin-manual-message");
    const button = $("#admin-manual-create");
    if (!name || !phone || !date || !time || !serviceIds.length) {
      message.textContent = "Completá nombre, teléfono, fecha, servicio y horario.";
      message.className = "booking-message";
      return;
    }
    if (date < localDateString()) {
      message.textContent = "Elegí una fecha de hoy en adelante.";
      message.className = "booking-message";
      return;
    }
    button.disabled = true;
    message.textContent = "Guardando turno…";
    message.className = "booking-message";
    try {
      const result = await adminApi("/rest/v1/rpc/samy_create_booking", {
        method: "POST",
        body: {
          p_client_name: name,
          p_client_phone: phone,
          p_booking_date: date,
          p_start_time: time,
          p_service_ids: serviceIds,
          p_notes: ""
        }
      });
      if (!result?.id) throw new Error("No se recibió la confirmación del turno.");
      message.textContent = "¡Turno cargado y confirmado! Ya aparece en Próximos turnos y el horario quedó reservado.";
      message.className = "booking-message success";
      $("#admin-manual-name").value = "";
      $("#admin-manual-phone").value = "";
      $("#admin-manual-time").value = "";
      await Promise.all([loadAdminBookings(), loadAdminManualSlots()]);
    } catch (error) {
      message.textContent = error.message || "No se pudo guardar el turno. Volvé a consultar los horarios.";
      message.className = "booking-message";
      await loadAdminManualSlots().catch(() => {});
    } finally {
      button.disabled = false;
    }
  }


  async function loadAdminWeek() {
    const monday = mondayOf($("#admin-week").value || localDateString());
    const dates = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(monday);
      date.setDate(date.getDate() + index);
      return adminDate(date);
    });
    const start = dates[0];
    const end = dates[5];
    adminWeekRows = await adminApi(`/rest/v1/availability_slots?select=id,slot_date,slot_time,active&slot_date=gte.${start}&slot_date=lte.${end}&order=slot_date.asc,slot_time.asc`);
    const names = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    const editor = $("#admin-week-editor");
    editor.replaceChildren();
    dates.forEach((date, index) => {
      const dayRows = adminWeekRows.filter((row) => String(row.slot_date).slice(0, 10) === date && row.active);
      const times = dayRows.map((row) => String(row.slot_time).slice(0, 5));
      const wrap = document.createElement("div");
      wrap.className = "admin-day";
      const label = document.createElement("label");
      label.textContent = `${names[index]} · ${new Date(`${date}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })}`;
      const input = document.createElement("input");
      input.className = "admin-day-times";
      input.dataset.date = date;
      input.value = times.join(", ");
      input.placeholder = "09:00, 10:00, 14:00";
      wrap.append(label, input);
      editor.append(wrap);
    });
  }

  async function saveAdminWeek() {
    const inputs = [...document.querySelectorAll(".admin-day-times")];
    const desired = new Map();
    for (const input of inputs) {
      const times = [...new Set(input.value.split(",").map((item) => item.trim()).filter(Boolean))];
      if (times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
        $("#admin-week-message").textContent = "Revisá el formato. Usá HH:MM y separá los horarios con comas.";
        return;
      }
      desired.set(input.dataset.date, times);
    }

    const message = $("#admin-week-message");
    message.textContent = "Guardando horarios…";
    try {
      for (const row of adminWeekRows) {
        const date = String(row.slot_date).slice(0, 10);
        const time = String(row.slot_time).slice(0, 5);
        const shouldBeActive = desired.get(date)?.includes(time) || false;
        if (Boolean(row.active) !== shouldBeActive) {
          await adminApi(`/rest/v1/availability_slots?id=eq.${encodeURIComponent(row.id)}`, {
            method: "PATCH", body: { active: shouldBeActive }
          });
        }
      }

      for (const [date, times] of desired) {
        for (const time of times) {
          const exists = adminWeekRows.some((row) =>
            String(row.slot_date).slice(0, 10) === date && String(row.slot_time).slice(0, 5) === time
          );
          if (!exists) {
            await adminApi("/rest/v1/availability_slots", {
              method: "POST", body: { slot_date: date, slot_time: time, active: true }
            });
          }
        }
      }
      await loadAdminWeek();
      message.textContent = "Horarios guardados. Ya se pueden consultar desde la reserva.";
      message.className = "booking-message success";
    } catch (error) {
      message.textContent = error.message || "No se pudieron guardar los horarios.";
    }
  }

  function bookingHasPassed(booking) {
    const date = String(booking.booking_date).slice(0, 10);
    if (date < localDateString()) return true;
    if (date > localDateString()) return false;
    const time = String(booking.start_time).slice(0, 5);
    const [hours, minutes] = time.split(":").map(Number);
    const start = new Date();
    start.setHours(hours, minutes, 0, 0);
    return start <= new Date();
  }

  function bookingDateLabel(booking) {
    const date = String(booking.booking_date).slice(0, 10);
    return new Date(date + "T12:00:00").toLocaleDateString("es-AR", {
      weekday: "short", day: "2-digit", month: "2-digit", year: "numeric"
    });
  }

  function renderUpcomingBookings(bookings) {
    const target = $("#admin-bookings");
    target.replaceChildren();
    const upcoming = bookings.filter(booking =>
      !bookingHasPassed(booking) && ["pendiente", "confirmado"].includes(booking.status)
    ).sort((a,b) =>
      String(a.booking_date).localeCompare(String(b.booking_date)) ||
      String(a.start_time).localeCompare(String(b.start_time))
    );
    if (!upcoming.length) {
      target.textContent = "No hay turnos próximos.";
      return;
    }
    upcoming.forEach(booking => {
      const card = document.createElement("div");
      card.className = "admin-booking";
      const heading = document.createElement("strong");
      heading.textContent = booking.client_name + " · " + bookingDateLabel(booking) + " · " + String(booking.start_time).slice(0,5);
      const detail = document.createElement("p");
      detail.textContent = booking.client_phone + " · " + booking.status + " · " + booking.duration_minutes + " min";
      card.append(heading, detail);
      const actions = document.createElement("div");
      actions.className = "admin-booking-actions";
      if (booking.status !== "confirmado") {
        const confirm = document.createElement("button");
        confirm.type = "button";
        confirm.textContent = "Confirmar";
        confirm.addEventListener("click", () => updateBookingStatus(booking.id, "confirmado"));
        actions.append(confirm);
      }
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Cancelar";
      cancel.addEventListener("click", () => updateBookingStatus(booking.id, "cancelado"));
      actions.append(cancel);
      card.append(actions);
      target.append(card);
    });
  }

  function historyClientKey(client) {
    const phone = String(client.phone || "").replace(/\s+/g, "");
    return phone || String(client.name || "sin teléfono").trim().toLowerCase();
  }

  async function saveArchivedHistoryClients() {
    await adminApi("/rest/v1/settings?on_conflict=id", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=minimal",
      body: { id: ARCHIVED_CLIENTS_SETTING_ID, value: { keys: [...archivedHistoryClients] } }
    });
  }

  function renderClientHistory(bookings) {
    const target = $("#admin-client-history");
    const search = ($("#admin-history-search")?.value || "").trim().toLowerCase();
    target.replaceChildren();
    const history = bookings.filter(booking =>
      bookingHasPassed(booking) || booking.status === "cancelado"
    );
    const clients = new Map();
    history.forEach(booking => {
      const phone = String(booking.client_phone || "").replace(/\s+/g, "");
      const key = phone || String(booking.client_name || "sin teléfono").toLowerCase();
      if (!clients.has(key)) clients.set(key, { name: booking.client_name, phone: booking.client_phone, bookings: [] });
      clients.get(key).bookings.push(booking);
    });
    const rows = [...clients.values()].filter(client =>
      (client.name + " " + client.phone).toLowerCase().includes(search) &&
      archivedHistoryClients.has(historyClientKey(client)) === showArchivedHistoryClients
    ).sort((a,b) => a.name.localeCompare(b.name, "es"));
    const toggle = $("#admin-history-toggle");
    if (toggle) toggle.textContent = showArchivedHistoryClients ? "Volver al historial" : "Ver clientas ocultas";
    if (!rows.length) {
      target.textContent = showArchivedHistoryClients ? "No hay clientas ocultas." : (history.length ? "No hay clientas que coincidan con la búsqueda." : "Todavía no hay turnos anteriores.");
      return;
    }
    rows.forEach(client => {
      const details = document.createElement("details");
      details.className = "client-history-card";
      const summary = document.createElement("summary");
      const title = document.createElement("strong");
      title.textContent = client.name || "Clienta";
      const meta = document.createElement("span");
      meta.textContent = (client.phone || "Sin teléfono") + " · " + client.bookings.length + (client.bookings.length === 1 ? " turno" : " turnos");
      summary.append(title, meta);
      details.append(summary);
      const action = document.createElement("button");
      action.type = "button";
      action.className = "history-archive-button";
      action.textContent = showArchivedHistoryClients ? "Restaurar al historial" : "Ocultar del historial";
      action.addEventListener("click", async () => {
        action.disabled = true;
        const key = historyClientKey(client);
        if (!showArchivedHistoryClients && !confirm("¿Ocultar a " + (client.name || "esta clienta") + " del historial? Sus turnos se conservarán.")) {
          action.disabled = false;
          return;
        }
        if (showArchivedHistoryClients) archivedHistoryClients.delete(key);
        else archivedHistoryClients.add(key);
        try {
          await saveArchivedHistoryClients();
          renderClientHistory(cachedAdminBookings);
        } catch (error) {
          if (showArchivedHistoryClients) archivedHistoryClients.add(key);
          else archivedHistoryClients.delete(key);
          alert(error.message || "No se pudo actualizar el historial.");
          action.disabled = false;
        }
      });
      details.append(action);
      client.bookings.sort((a,b) =>
        String(b.booking_date).localeCompare(String(a.booking_date)) ||
        String(b.start_time).localeCompare(String(a.start_time))
      ).forEach(booking => {
        const item = document.createElement("div");
        item.className = "history-booking";
        const date = document.createElement("strong");
        date.textContent = bookingDateLabel(booking) + " · " + String(booking.start_time).slice(0,5);
        const info = document.createElement("p");
        info.textContent = booking.duration_minutes + " min · " + booking.status;
        item.append(date, info);
        if (booking.status === "confirmado" && bookingHasPassed(booking)) {
          const done = document.createElement("button");
          done.type = "button";
          done.className = "history-archive-button";
          done.textContent = "Marcar como realizado";
          done.addEventListener("click", () => updateBookingStatus(booking.id, "realizado"));
          item.append(done);
        }
        details.append(item);
      });
      target.append(details);
    });
  }

  let cachedAdminBookings = [];
  async function loadAdminBookings() {
    const target = $("#admin-bookings");
    target.textContent = "Cargando turnos…";
    try {
      cachedAdminBookings = await adminApi("/rest/v1/bookings?select=id,client_name,client_phone,booking_date,start_time,duration_minutes,status&order=booking_date.desc,start_time.asc&limit=1000");
      const archivedRows = await adminApi("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(ARCHIVED_CLIENTS_SETTING_ID));
      archivedHistoryClients = new Set(archivedRows?.[0]?.value?.keys || []);
      renderUpcomingBookings(cachedAdminBookings || []);
      renderClientHistory(cachedAdminBookings || []);
      if ($("#admin-revenue-month")) renderAdminRevenue();
    } catch (error) {
      target.textContent = error.message || "No se pudieron cargar los turnos.";
    }
  }

  $("#admin-revenue-month").addEventListener("change", renderAdminRevenue);
  $("#admin-history-search").addEventListener("input", () => renderClientHistory(cachedAdminBookings));
  $("#admin-history-toggle").addEventListener("click", () => {
    showArchivedHistoryClients = !showArchivedHistoryClients;
    renderClientHistory(cachedAdminBookings);
  });

  async function updateBookingStatus(id, status) {
    try {
      await adminApi(`/rest/v1/bookings?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH", body: { status }
      });
      await loadAdminBookings();
    } catch (error) {
      alert(error.message || "No se pudo actualizar el turno.");
    }
  }

  $("#waitlist-open").addEventListener("click", () => { $("#waitlist-form").classList.toggle("hidden"); $("#waitlist-date").min = localDateString(); });
  $("#waitlist-submit").addEventListener("click", submitWaitlistEntry);
  $("#admin-open").addEventListener("click", () => openAdminPanel().catch((error) => adminMessage(error.message)));
  $("#admin-close").addEventListener("click", () => $("#admin-panel").classList.add("hidden"));
  $("#admin-login-button").addEventListener("click", adminLogin);
  $("#admin-reset").addEventListener("click", recoverAdminPassword);
  $("#admin-logout").addEventListener("click", logoutAdmin);
  $("#admin-week").addEventListener("change", () => loadAdminWeek().catch((error) => {
    $("#admin-week-message").textContent = error.message;
  }));
  $("#admin-save-week").addEventListener("click", saveAdminWeek);
  $("#admin-manual-date").min = localDateString();
  $("#admin-manual-date").value = localDateString();
  $("#admin-manual-date").addEventListener("change", () => loadAdminManualSlots().catch((error) => {
    $("#admin-manual-message").textContent = error.message || "No se pudieron consultar los horarios.";
  }));
  $("#admin-manual-pick-contact").addEventListener("click", () => {
    if (window.SamyNative && typeof window.SamyNative.pickContact === "function") {
      window.SamyNative.pickContact();
    } else {
      $("#admin-manual-message").textContent = "La selección de contactos está disponible desde la app Android.";
    }
  });
  window.onSamyContactPicked = (name, phone) => {
    if (name) $("#admin-manual-name").value = name;
    if (phone) $("#admin-manual-phone").value = phone;
    $("#admin-manual-name").dispatchEvent(new Event("input", { bubbles: true }));
    $("#admin-manual-phone").dispatchEvent(new Event("input", { bubbles: true }));
    $("#admin-manual-message").textContent = name
      ? "Contacto cargado. Revisá los datos y elegí el turno."
      : "No se pudo leer ese contacto.";
  };
  $("#admin-manual-create").addEventListener("click", createManualBooking);
  $("#admin-add-service").addEventListener("click", createAdminService);
  $("#admin-logo-upload").addEventListener("click", uploadSalonLogo);
  $("#admin-logo-remove").addEventListener("click", resetSalonLogo);
  $("#admin-promo-upload").addEventListener("click", uploadPromotion);
  $("#admin-promo-remove").addEventListener("click", removePromotion);
  $("#admin-promotions-gallery-upload").addEventListener("click", uploadPromotionAlbum);
  $("#admin-work-gallery-upload").addEventListener("click", uploadWorkAlbum);
  $("#promo-image").addEventListener("click", () => {
    const url = $("#promo-image").getAttribute("src");
    if (url) openWorkAlbum({ title: currentPromoBannerTitle, cover: { url }, photos: [] }, "promotions");
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js?v=26").catch(() => {}));
  }

  dateInput.min = localDateString();
  restoreCustomer();
  loadClientBookingFromServer();
  loadSalonLogo().catch(() => {});
  loadPromotion().catch(() => {});
  Promise.all([loadPublicGallery("promotions"), loadPublicGallery("works")]).catch((error) => console.warn("No se pudieron cargar las galerías públicas:", error));
  loadServices().catch((error) => {
    $("#connection-note").textContent = error.message || "No pudimos conectar con el salón.";
  });
})();