(() => {
  "use strict";

  const config = window.SAMY_SUPABASE_CONFIG;
  const CUSTOMER_KEY = "samyFNailsCustomerV1";
  const SERVICE_NAMES = [
    "Capping",
    "Semipermanente manos",
    "Semipermanente pies",
    "Soft Gel",
    "Esmaltado Tradicional"
  ];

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
      Authorization: `Bearer ${config.publishableKey}`,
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
    const filter = encodeURIComponent(`(${SERVICE_NAMES.join(",")})`);
    const [rows, pairs] = await Promise.all([
      api(`/rest/v1/services?select=id,name,duration_minutes&active=eq.true&name=in.${filter}&order=name.asc`),
      api("/rest/v1/service_parallel?select=service_id,parallel_service_id")
    ]);

    services = (rows || []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      duration: Number(row.duration_minutes) || 60
    }));
    parallelPairs = new Set((pairs || []).map((pair) => pairKey(pair.service_id, pair.parallel_service_id)));

    if (!services.length) {
      $("#connection-note").textContent = "Todavía no hay servicios activos para reservar.";
      return;
    }
    $("#connection-note").textContent = "Servicios del salón actualizados.";
    renderServices();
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

  function renderServices() {
    grid.replaceChildren();
    for (const service of services) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "service-card" + (selectedServices.has(service.id) ? " selected" : "");
      card.setAttribute("aria-pressed", String(selectedServices.has(service.id)));

      const name = document.createElement("span");
      name.className = "service-name";
      name.textContent = service.name;
      const check = document.createElement("span");
      check.className = "service-check";
      check.textContent = "✓";
      card.append(name, check);

      card.addEventListener("click", () => {
        if (selectedServices.has(service.id)) selectedServices.delete(service.id);
        else selectedServices.add(service.id);
        selectedSlot = "";
        renderServices();
        continueButton.disabled = selectedServices.size === 0;
      });
      grid.append(card);
    }
  }

  function restoreCustomer() {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null");
      if (saved) {
        $("#client-name").value = saved.name || "";
        $("#client-phone").value = saved.phone || "";
      }
    } catch {
      localStorage.removeItem(CUSTOMER_KEY);
    }
  }

  function saveCustomer() {
    localStorage.setItem(CUSTOMER_KEY, JSON.stringify({
      name: $("#client-name").value.trim(),
      phone: $("#client-phone").value.trim()
    }));
  }

  async function loadSlots() {
    selectedSlot = "";
    bookingButton.disabled = true;
    const date = dateInput.value;
    const target = $("#slots-grid");
    target.replaceChildren();
    if (!date || !selectedServices.size) {
      target.textContent = "Elegí servicios y una fecha.";
      return;
    }

    target.textContent = "Consultando disponibilidad…";
    try {
      const rows = await api("/rest/v1/rpc/samy_available_slots", {
        method: "POST",
        body: { p_date: date, p_duration_minutes: selectedDuration() }
      });
      availableSlots = (rows || []).map((row) => String(row.slot_time || row).slice(0, 5));
      target.replaceChildren();

      if (!availableSlots.length) {
        target.textContent = "No hay horarios disponibles para esa fecha. Probá otro día.";
        return;
      }

      for (const time of availableSlots) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "slot-button";
        button.textContent = time;
        button.addEventListener("click", () => {
          selectedSlot = time;
          target.querySelectorAll(".slot-button").forEach((item) => item.classList.toggle("selected", item === button));
          bookingButton.disabled = false;
          setMessage("");
        });
        target.append(button);
      }
    } catch (error) {
      target.textContent = error.message;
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
    $("#slots-grid").textContent = "Elegí una fecha para consultar los horarios.";
    selectedSlot = "";
    bookingButton.disabled = true;
    setMessage("");
  });

  $("#back-button").addEventListener("click", () => {
    $("#calendar-screen").classList.add("hidden");
    $("#services-screen").classList.remove("hidden");
    setMessage("");
  });

  dateInput.addEventListener("change", loadSlots);
  $("#client-name").addEventListener("change", saveCustomer);
  $("#client-phone").addEventListener("change", saveCustomer);

  bookingButton.addEventListener("click", async () => {
    const name = $("#client-name").value.trim();
    const phone = $("#client-phone").value.trim();
    const date = dateInput.value;
    if (!name || !phone || !date || !selectedSlot || !selectedServices.size) {
      setMessage("Completá tu nombre, teléfono, fecha y horario.");
      return;
    }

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
      setMessage(`¡Turno agendado! ¡Te espero! 💜\n${serviceLabel}\n${dateLabel} · ${selectedSlot}\nA nombre de ${name}.`, "success");
      selectedSlot = "";
      selectedServices.clear();
      renderServices();
      continueButton.disabled = true;
    } catch (error) {
      setMessage(error.message || "No pudimos confirmar el turno. Elegí otro horario e intentá nuevamente.");
      await loadSlots();
    } finally {
      bookingButton.disabled = !selectedSlot;
    }
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }

  dateInput.min = localDateString();
  restoreCustomer();
  loadServices().catch((error) => {
    $("#connection-note").textContent = error.message || "No pudimos conectar con el salón.";
  });
})();