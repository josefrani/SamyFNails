(() => {
  "use strict";

  const config = window.SAMY_SUPABASE_CONFIG;
  const CUSTOMER_KEY = "samyFNailsCustomerV1";

  const CLIENT_BOOKING_KEY = "samyFNailsUpcomingBookingsV2";
  const PROMO_SETTING_ID = "promo_banner";
  const LOGO_SETTING_ID = "salon_logo";
  const ARCHIVED_CLIENTS_SETTING_ID = "archived_history_clients";
  let archivedHistoryClients = new Set();
  let showArchivedHistoryClients = false;
  const DEFAULT_LOGO_URL = "https://raw.githubusercontent.com/josefrani/SamyNails/redise%C3%B1o-interfaz/assets/samy-logo.png";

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
    const bookings = readClientBookings();
    const candidates = bookings
      .filter((booking) => booking.bookingId && clientBookingIsActive(booking) && !clientBookingIsPast(booking))
      .sort((a, b) => (String(a.bookingDate) + String(a.startTime)).localeCompare(String(b.bookingDate) + String(b.startTime)));

    if (candidates.length) {
      const localBooking = candidates[0];
      try {
        const known = await api("/rest/v1/rpc/samy_get_client_booking", {
          method: "POST",
          body: {
            p_booking_id: String(localBooking.bookingId),
            p_client_phone: customer.phone
          }
        });
        if (known?.id) {
          const updated = bookings.filter((item) => String(item.bookingId) !== String(localBooking.bookingId));
          if (clientBookingIsActive(known)) {
            updated.push({
              ...localBooking,
              bookingId: known.id,
              name: known.name || localBooking.name || customer.name,
              bookingDate: known.bookingDate,
              startTime: known.startTime,
              serviceLabel: known.serviceLabel || localBooking.serviceLabel,
              status: known.status
            });
          }
          localStorage.setItem(CLIENT_BOOKING_KEY, JSON.stringify(updated));
          renderClientUpcomingBooking();
          return;
        }
      } catch (error) {
        console.warn("No se pudo actualizar el turno guardado; se buscará por datos de clienta.", error);
      }
    }

    try {
      const booking = await api("/rest/v1/rpc/samy_get_client_upcoming_booking", {
        method: "POST",
        body: {
          p_client_phone: customer.phone,
          p_client_name: customer.name
        }
      });
      if (!booking?.id) {
        // Supabase no encontró ningún turno activo para esta clienta.
        // Vaciar todas las copias locales evita resucitar reservas canceladas.
        localStorage.removeItem(CLIENT_BOOKING_KEY);
        localStorage.removeItem("samyFNailsUpcomingBookingV1");
        renderClientUpcomingBooking();
        return;
      }
      if (!clientBookingIsActive(booking)) {
        const activeBookings = bookings.filter((item) => String(item.bookingId || "") !== String(booking.id) && clientBookingIsActive(item));
        localStorage.setItem(CLIENT_BOOKING_KEY, JSON.stringify(activeBookings));
        renderClientUpcomingBooking();
        return;
      }
      const recovered = {
        bookingId: String(booking.id),
        name: booking.name || customer.name,
        bookingDate: booking.bookingDate,
        startTime: booking.startTime,
        serviceLabel: booking.serviceLabel || "Tu turno en Samy F. Nails",
        status: booking.status || "confirmado",
        savedAt: Date.now()
      };
      const updated = bookings.filter((item) => String(item.bookingId || "") !== String(booking.id));
      updated.push(recovered);
      localStorage.setItem(CLIENT_BOOKING_KEY, JSON.stringify(updated));
      renderClientUpcomingBooking();
    } catch (error) {
      console.warn("No se pudo recuperar el próximo turno por teléfono:", error);
      // Ante una consulta fallida no mostrar datos locales que podrían estar cancelados.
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

  async function verifyAdmin() {
    const userId = adminSession?.user?.id;
    if (!adminSession?.access_token || !userId) return false;
    const rows = await adminApi(`/rest/v1/admin_users?select=user_id&user_id=eq.${encodeURIComponent(userId)}&limit=1`);
    return Boolean(rows?.length);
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

  async function loadAdminData() {
    await loadServices();
    const value = $("#admin-week").value || localDateString();
    $("#admin-week").value = value;
    await Promise.all([loadAdminServices(), loadAdminWeek(), loadAdminBookings()]);
    loadPromotion().catch(() => {});
  }



  async function loadSalonLogo() {
    const rows = await api("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(LOGO_SETTING_ID));
    const url = rows?.[0]?.value?.url || DEFAULT_LOGO_URL;
    const logo = $("#salon-logo");
    logo.src = url;
    logo.style.display = "block";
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
        body: { id: PROMO_SETTING_ID, value: { url: publicUrl, path } }
      });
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
    const configItem = GALLERY_CONFIG[kind];
    const request = admin ? adminApi : api;
    const rows = await request("/rest/v1/settings?select=value&id=eq." + encodeURIComponent(configItem.settingId));
    return Array.isArray(rows?.[0]?.value?.items) ? rows[0].value.items : [];
  }

  async function readWorkAlbums(admin = false) {
    const rows = await (admin ? adminApi : api)("/rest/v1/settings?select=value&id=eq.work_gallery");
    const items = Array.isArray(rows?.[0]?.value?.items) ? rows[0].value.items : [];
    if (!items.length || items[0]?.photos) return items;
    // Compatibilidad: las fotos publicadas con la galería anterior quedan reunidas en un álbum.
    const legacy = items.filter(item => item?.url);
    return legacy.length ? [{ id: "legacy-work-album", title: "Mis trabajos", cover: legacy[0], photos: legacy }] : [];
  }

  let workAlbumModal = null;
  let workAlbumPhotos = [];
  let workAlbumIndex = 0;

  function ensureWorkAlbumModal() {
    if (workAlbumModal) return workAlbumModal;
    const modal = document.createElement("div");
    modal.className = "work-album-modal hidden";
    modal.innerHTML = '<div class="work-album-dialog" role="dialog" aria-modal="true" aria-label="Galería de trabajos"><button class="work-album-close" type="button" aria-label="Cerrar">×</button><button class="work-album-prev" type="button" aria-label="Foto anterior">‹</button><img class="work-album-image" alt="Trabajo de Samy"><button class="work-album-next" type="button" aria-label="Foto siguiente">›</button><p class="work-album-counter"></p></div>';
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
    modal.querySelector(".work-album-prev").hidden = workAlbumPhotos.length < 2;
    modal.querySelector(".work-album-next").hidden = workAlbumPhotos.length < 2;
  }

  function openWorkAlbum(album) {
    workAlbumPhotos = (album.photos || []).filter(photo => photo?.url);
    if (!workAlbumPhotos.length && album.cover?.url) workAlbumPhotos = [album.cover];
    if (!workAlbumPhotos.length) return;
    showWorkAlbumPhoto(0);
    ensureWorkAlbumModal().classList.remove("hidden");
  }

  async function loadPublicGallery(kind) {
    const configItem = GALLERY_CONFIG[kind];
    const section = $(configItem.section);
    const target = $(configItem.publicTarget);
    target.replaceChildren();
    if (kind === "works") {
      const albums = await readWorkAlbums();
      albums.forEach(album => {
        if (!album?.cover?.url) return;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "work-album-card";
        const image = document.createElement("img");
        image.src = album.cover.url;
        image.alt = "Portada del álbum " + (album.title || "Mis trabajos");
        image.loading = "lazy";
        const caption = document.createElement("span");
        caption.className = "work-album-caption";
        const title = document.createElement("strong");
        title.textContent = album.title || "Mis trabajos";
        const count = document.createElement("small");
        count.textContent = (album.photos || []).length + ((album.photos || []).length === 1 ? " foto" : " fotos");
        caption.append(title, count);
        card.append(image, caption);
        card.addEventListener("click", () => openWorkAlbum(album));
        target.append(card);
      });
    } else {
      const items = await readGalleryItems(kind);
      items.forEach((item, index) => {
        if (!item?.url) return;
        const figure = document.createElement("figure");
        figure.className = "gallery-photo";
        const image = document.createElement("img");
        image.src = item.url;
        image.alt = "Promoción de Samy F. Nails " + (index + 1);
        image.loading = "lazy";
        figure.append(image);
        target.append(figure);
      });
    }
    section.classList.toggle("hidden", !target.childElementCount);
  }

  async function saveWorkAlbums(albums) {
    await adminApi("/rest/v1/settings?on_conflict=id", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { id: "work_gallery", value: { items: albums } }
    });
  }

  async function uploadWorkPhotoFiles(files) {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!files.length) throw new Error("Elegí una o más fotos.");
    if (files.some(file => !allowed.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      throw new Error("Cada imagen debe ser JPG, PNG o WEBP de hasta 5 MB.");
    }
    const uploaded = [];
    for (const file of files) {
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = "gallery-work-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + extension;
      const response = await fetch(config.url.replace(/\\/$/, "") + "/storage/v1/object/samy-promotions/" + path, {
        method: "POST",
        headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type, "x-upsert": "false" },
        body: file
      });
      if (!response.ok) throw new Error(await response.text() || "No se pudo subir una de las imágenes.");
      uploaded.push({ path, url: config.url.replace(/\\/$/, "") + "/storage/v1/object/public/samy-promotions/" + path });
    }
    return uploaded;
  }

  async function loadAdminGallery(kind) {
    const configItem = GALLERY_CONFIG[kind];
    const target = $(configItem.editor);
    target.replaceChildren();
    if (kind === "works") {
      const albums = await readWorkAlbums(true);
      if (!albums.length) {
        const empty = document.createElement("p");
        empty.className = "field-hint";
        empty.textContent = "Todavía no hay álbumes publicados.";
        target.append(empty);
        return;
      }
      albums.forEach((album) => {
        const card = document.createElement("div");
        card.className = "admin-gallery-item admin-work-album-item";
        const image = document.createElement("img");
        image.src = album.cover?.url || "";
        image.alt = "Portada de " + (album.title || "Mis trabajos");
        const heading = document.createElement("strong");
        heading.textContent = album.title || "Mis trabajos";
        const photos = (album.photos || []).filter(photo => photo?.url);
        const count = document.createElement("small");
        count.textContent = photos.length + (photos.length === 1 ? " foto interior" : " fotos interiores");

        const addLabel = document.createElement("label");
        addLabel.className = "work-album-add-label";
        addLabel.textContent = "Agregar fotos a este álbum";
        const addInput = document.createElement("input");
        addInput.type = "file";
        addInput.accept = "image/jpeg,image/png,image/webp";
        addInput.multiple = true;
        addInput.setAttribute("aria-label", "Seleccionar varias fotos para agregar al álbum");
        const addButton = document.createElement("button");
        addButton.type = "button";
        addButton.textContent = "Agregar fotos";
        addButton.addEventListener("click", async () => {
          const selected = [...(addInput.files || [])];
          const message = $(configItem.message);
          if (!selected.length) { message.textContent = "Elegí una o más fotos para agregar."; return; }
          addButton.disabled = true;
          message.textContent = "Agregando fotos al álbum…";
          let uploaded = [];
          try {
            uploaded = await uploadWorkPhotoFiles(selected);
            const current = await readWorkAlbums(true);
            const updated = current.map(item => item.id === album.id
              ? { ...item, photos: [...(item.photos || []), ...uploaded] }
              : item);
            await saveWorkAlbums(updated);
            await Promise.all([loadAdminGallery("works"), loadPublicGallery("works")]);
            message.textContent = uploaded.length + (uploaded.length === 1 ? " foto agregada." : " fotos agregadas.");
          } catch (error) {
            if (uploaded.length) fetch(config.url.replace(/\\/$/, "") + "/storage/v1/object/samy-promotions", {
              method: "DELETE",
              headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
              body: JSON.stringify({ prefixes: uploaded.map(item => item.path) })
            }).catch(() => {});
            message.textContent = error.message || "No se pudieron agregar las fotos.";
            addButton.disabled = false;
          }
        });
        addLabel.append(addInput);

        const photoList = document.createElement("div");
        photoList.className = "work-album-photo-list";
        photos.forEach((photo, photoIndex) => {
          const photoItem = document.createElement("div");
          photoItem.className = "work-album-photo-item";
          const thumb = document.createElement("img");
          thumb.src = photo.url;
          thumb.alt = "Foto " + (photoIndex + 1) + " de " + (album.title || "álbum");
          const removePhoto = document.createElement("button");
          removePhoto.type = "button";
          removePhoto.textContent = "Quitar foto";
          removePhoto.addEventListener("click", async () => {
            removePhoto.disabled = true;
            const message = $(configItem.message);
            message.textContent = "Quitando foto…";
            try {
              const current = await readWorkAlbums(true);
              const updated = current.map(item => item.id === album.id
                ? { ...item, photos: (item.photos || []).filter((_, idx) => idx !== photoIndex) }
                : item);
              await saveWorkAlbums(updated);
              if (photo.path) {
                const response = await fetch(config.url.replace(/\\/$/, "") + "/storage/v1/object/samy-promotions", {
                  method: "DELETE",
                  headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
                  body: JSON.stringify({ prefixes: [photo.path] })
                });
                if (!response.ok) throw new Error(await response.text() || "La foto se quitó del álbum, pero no se pudo borrar el archivo.");
              }
              await Promise.all([loadAdminGallery("works"), loadPublicGallery("works")]);
              message.textContent = "Foto quitada del álbum.";
            } catch (error) {
              message.textContent = error.message || "No se pudo quitar la foto.";
              removePhoto.disabled = false;
            }
          });
          photoItem.append(thumb, removePhoto);
          photoList.append(photoItem);
        });

        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Quitar álbum completo";
        remove.addEventListener("click", async () => {
          remove.disabled = true;
          const message = $(configItem.message);
          message.textContent = "Quitando álbum…";
          try {
            const current = await readWorkAlbums(true);
            const remaining = current.filter(item => item.id !== album.id);
            await saveWorkAlbums(remaining);
            const paths = [...new Set([album.cover?.path, ...photos.map(photo => photo.path)].filter(Boolean))];
            if (paths.length) {
              const response = await fetch(config.url.replace(/\\/$/, "") + "/storage/v1/object/samy-promotions", {
                method: "DELETE",
                headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
                body: JSON.stringify({ prefixes: paths })
              });
              if (!response.ok) throw new Error(await response.text() || "El álbum se quitó, pero no se pudieron borrar todas las imágenes.");
            }
            await Promise.all([loadAdminGallery("works"), loadPublicGallery("works")]);
            message.textContent = "Álbum quitado.";
          } catch (error) {
            message.textContent = error.message || "No se pudo quitar el álbum.";
            remove.disabled = false;
          }
        });
        card.append(image, heading, count, addLabel, addButton, photoList, remove);
        target.append(card);
      });
      return;
    }
    const items = await readGalleryItems(kind, true);
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "field-hint";
      empty.textContent = "Todavía no hay imágenes publicadas.";
      target.append(empty);
      return;
    }
    items.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = "admin-gallery-item";
      const image = document.createElement("img");
      image.src = item.url;
      image.alt = "Imagen " + (index + 1) + " de " + configItem.title;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Quitar";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        const message = $(configItem.message);
        message.textContent = "Quitando imagen…";
        try {
          if (item.path) {
            const response = await fetch(config.url.replace(/\\/$/, "") + "/storage/v1/object/samy-promotions", {
              method: "DELETE",
              headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
              body: JSON.stringify({ prefixes: [item.path] })
            });
            if (!response.ok) throw new Error(await response.text() || "No se pudo borrar la imagen.");
          }
          const remaining = items.filter((_, itemIndex) => itemIndex !== index);
          await adminApi("/rest/v1/settings?on_conflict=id", {
            method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
            body: { id: configItem.settingId, value: { items: remaining } }
          });
          await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
          message.textContent = "Imagen quitada.";
        } catch (error) {
          message.textContent = error.message || "No se pudo quitar la imagen.";
          remove.disabled = false;
        }
      });
      card.append(image, remove);
      target.append(card);
    });
  }

  async function uploadWorkAlbum() {
    const titleInput = $("#admin-work-gallery-title");
    const coverInput = $("#admin-work-gallery-cover");
    const photosInput = $("#admin-work-gallery-files");
    const button = $("#admin-work-gallery-upload");
    const message = $("#admin-work-gallery-message");
    const title = titleInput.value.trim();
    const coverFile = coverInput.files?.[0];
    const files = [...(photosInput.files || [])];
    const selected = [coverFile, ...files].filter(Boolean);
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!title) { message.textContent = "Escribí un título para el álbum."; return; }
    if (!coverFile) { message.textContent = "Elegí una foto principal para la portada."; return; }
    if (!files.length) { message.textContent = "Elegí al menos una foto para el álbum."; return; }
    if (selected.some(file => !allowed.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      message.textContent = "Cada imagen debe ser JPG, PNG o WEBP de hasta 5 MB.";
      return;
    }
    button.disabled = true;
    message.textContent = "Publicando álbum…";
    const uploadedPaths = [];
    try {
      const uploadOne = async (file) => {
        const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const path = "gallery-work-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + extension;
        const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions/" + path, {
          method: "POST",
          headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type, "x-upsert": "false" },
          body: file
        });
        if (!response.ok) throw new Error(await response.text() || "No se pudo subir una de las imágenes.");
        uploadedPaths.push(path);
        return { path, url: config.url.replace(/\/$/, "") + "/storage/v1/object/public/samy-promotions/" + path };
      };
      const cover = await uploadOne(coverFile);
      const photos = [];
      for (const file of files) photos.push(await uploadOne(file));
      const albums = await readWorkAlbums(true);
      albums.unshift({ id: "work-" + Date.now(), title, cover, photos });
      await adminApi("/rest/v1/settings?on_conflict=id", {
        method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
        body: { id: "work_gallery", value: { items: albums } }
      });
      titleInput.value = "";
      coverInput.value = "";
      photosInput.value = "";
      await Promise.all([loadAdminGallery("works"), loadPublicGallery("works")]);
      message.textContent = "Álbum publicado correctamente.";
    } catch (error) {
      message.textContent = error.message || "No se pudo publicar el álbum.";
      if (uploadedPaths.length) {
        fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions", {
          method: "DELETE",
          headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: uploadedPaths })
        }).catch(() => {});
      }
    } finally { button.disabled = false; }
  }

  async function uploadGalleryImages(kind) {
    const configItem = GALLERY_CONFIG[kind];
    const input = $(configItem.input);
    const files = [...(input.files || [])];
    const button = $(configItem.upload);
    const message = $(configItem.message);
    if (!files.length) { message.textContent = "Elegí una o más imágenes primero."; return; }
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (files.some(file => !allowed.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      message.textContent = "Cada imagen debe ser JPG, PNG o WEBP de hasta 5 MB.";
      return;
    }
    button.disabled = true;
    message.textContent = "Subiendo imágenes…";
    try {
      const items = await readGalleryItems(kind, true);
      const added = [];
      for (const file of files) {
        const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const path = configItem.prefix + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + extension;
        const response = await fetch(config.url.replace(/\/$/, "") + "/storage/v1/object/samy-promotions/" + path, {
          method: "POST",
          headers: { apikey: config.publishableKey, Authorization: "Bearer " + adminSession.access_token, "Content-Type": file.type, "x-upsert": "false" },
          body: file
        });
        if (!response.ok) throw new Error(await response.text() || "No se pudo subir una de las imágenes.");
        added.push({ path, url: config.url.replace(/\/$/, "") + "/storage/v1/object/public/samy-promotions/" + path });
      }
      await adminApi("/rest/v1/settings?on_conflict=id", {
        method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
        body: { id: configItem.settingId, value: { items: [...items, ...added] } }
      });
      input.value = "";
      await Promise.all([loadAdminGallery(kind), loadPublicGallery(kind)]);
      message.textContent = added.length + (added.length === 1 ? " imagen publicada." : " imágenes publicadas.");
    } catch (error) {
      message.textContent = error.message || "No se pudieron publicar las imágenes.";
    } finally { button.disabled = false; }
  }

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
    } catch (error) {
      target.textContent = error.message || "No se pudieron cargar los turnos.";
    }
  }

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
  $("#admin-manual-create").addEventListener("click", createManualBooking);
  $("#admin-add-service").addEventListener("click", createAdminService);
  $("#admin-logo-upload").addEventListener("click", uploadSalonLogo);
  $("#admin-logo-remove").addEventListener("click", resetSalonLogo);
  $("#admin-promo-upload").addEventListener("click", uploadPromotion);
  $("#admin-promo-remove").addEventListener("click", removePromotion);
  $("#admin-promotions-gallery-upload").addEventListener("click", () => uploadGalleryImages("promotions"));
  $("#admin-work-gallery-upload").addEventListener("click", uploadWorkAlbum);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js?v=24").catch(() => {}));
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