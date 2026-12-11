const services = [
  { id: "semi-manos", name: "Semipermanente manos" },
  { id: "semi-pies", name: "Semipermanente pies" },
  { id: "soft-gel", name: "Soft gel" },
  { id: "capping", name: "Capping" },
  { id: "tradicional", name: "Esmaltado tradicional" }
];

const selected = new Set();
const grid = document.querySelector("#services-grid");
const continueButton = document.querySelector("#continue-button");
const servicesScreen = document.querySelector("#services-screen");
const calendarScreen = document.querySelector("#calendar-screen");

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