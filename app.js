const fallbackServices = [
  { id: "semi-manos", name: "Semipermanente manos" },
  { id: "semi-pies", name: "Semipermanente pies" },
  { id: "soft-gel", name: "Soft Gel" },
  { id: "capping", name: "Capping" },
  { id: "tradicional", name: "Esmaltado Tradicional" }
];

let services = [...fallbackServices];
const selected = new Set();
const grid = document.querySelector("#services-grid");
const continueButton = document.querySelector("#continue-button");
const servicesScreen = document.querySelector("#services-screen");
const calendarScreen = document.querySelector("#calendar-screen");
const connectionNote = document.querySelector("#connection-note");

async function loadServices() {
  const config = window.SAMY_SUPABASE_CONFIG;
  if (!config?.url || !config?.publishableKey) {
    connectionNote.textContent = "No se pudo iniciar la conexión. Mostramos el catálogo inicial.";
    return;
  }

  try {
    const response = await fetch(
      `${config.url}/rest/v1/services?select=id,name,duration_minutes&active=eq.true&name=in.(Capping,Semipermanente%20manos,Semipermanente%20pies,Soft%20Gel,Esmaltado%20Tradicional)&order=name.asc`,
      {
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${config.publishableKey}`
        }
      }
    );

    if (!response.ok) throw new Error("No se pudo consultar el catálogo.");
    const databaseServices = await response.json();

    if (databaseServices.length > 0) {
      services = databaseServices;
      connectionNote.textContent = "Catálogo actualizado.";
    } else {
      connectionNote.textContent = "Conexión lista. Estamos preparando los servicios del salón.";
    }
  } catch (error) {
    console.error("SamyFNails: error al cargar servicios", error);
    connectionNote.textContent = "No pudimos actualizar el catálogo. Mostramos las opciones iniciales.";
  }

  renderServices();
}

function renderServices() {
  grid.innerHTML = "";
  for (const service of services) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "service-card" + (selected.has(service.id) ? " selected" : "");
    card.setAttribute("aria-pressed", String(selected.has(service.id)));
    const name = document.createElement("span");
    name.className = "service-name";
    name.textContent = service.name;
    const check = document.createElement("span");
    check.className = "service-check";
    check.textContent = "✓";
    card.append(name, check);
    card.addEventListener("click", () => {
      if (selected.has(service.id)) selected.delete(service.id);
      else selected.add(service.id);
      renderServices();
    });
    grid.append(card);
  }
  continueButton.disabled = selected.size === 0;
}

continueButton.addEventListener("click", () => {
  const names = services.filter(service => selected.has(service.id)).map(service => service.name);
  document.querySelector("#selected-summary").textContent = names.join(" · ");
  servicesScreen.classList.add("hidden");
  calendarScreen.classList.remove("hidden");
});

document.querySelector("#back-button").addEventListener("click", () => {
  calendarScreen.classList.add("hidden");
  servicesScreen.classList.remove("hidden");
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

renderServices();
loadServices();