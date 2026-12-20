const tag = "heat-curve-panel";
const definitions = {
  monitor: [],
  vaillant: ["slope", "room"],
  wolf: ["base", "start", "design_outdoor", "design_flow"],
};
const labels = {
  title: ["Heating curve", "Heizkurve"],
  outdoor: ["Outdoor temperature", "Außentemperatur"],
  target: ["Target flow", "Vorlauf-Soll"],
  actual: ["Measured flow", "Vorlauf-Ist"],
  minimum: ["Minimum flow", "Mindestvorlauf"],
  slope: ["Slope", "Steilheit"],
  room: ["Target room temperature", "Raumwunschtemperatur"],
  base: ["Base flow temperature", "Sockeltemperatur"],
  start: ["Curve start temperature", "Startpunkt Heizkurve"],
  design_outdoor: ["Design outdoor temperature", "Normaußentemperatur"],
  design_flow: ["Flow at design outdoor temperature", "Vorlauf bei Normaußentemperatur"],
  correction: ["BM-2 temperature adjustment (−4 to +4)", "BM-2-Temperaturanpassung (−4 bis +4)"],
  calculated: ["Calculated flow in normal heating", "Berechneter Vorlauf im Permanentbetrieb"],
  preview_flow: ["Preview flow at current outdoor temperature", "Vorlauf-Vorschau bei aktueller Außentemperatur"],
  correction_missing: ["Temperature adjustment unavailable. The base curve is shown.", "Temperaturanpassung nicht verfügbar. Angezeigt wird die Grundkurve."],
  saved: ["Configured curve", "Eingestellte Heizkurve"],
  preview: ["Preview", "Vorschau"],
  apply: ["Apply", "Übernehmen"],
  reset: ["Reset", "Zurücksetzen"],
  waiting: ["Select your entities in the card editor.", "Wähle deine Entitäten im Karteneditor."],
  unavailable: ["Some curve values are unavailable or invalid.", "Kurvenwerte fehlen oder sind ungültig."],
  invalid: ["Check the entered values and their limits.", "Prüfe die Eingaben und ihre Grenzwerte."],
  conflict: ["A setting changed in Home Assistant. Reset the draft to use the latest values.", "Ein Wert wurde in Home Assistant geändert. Setze den Entwurf zurück."],
  sending: ["Sending changes…", "Änderungen werden übermittelt …"],
  sent: ["Sent. The curve updates when the controller reports the new values.", "Übermittelt. Die Kurve folgt der Rückmeldung des Reglers."],
  failed: ["A request failed. Check the reported settings before trying again.", "Eine Anfrage ist fehlgeschlagen. Prüfe vor einem neuen Versuch die gemeldeten Einstellungen."],
  hint: ["The lines are calculated estimates. The markers show the live readings.", "Die Linien sind berechnete Näherungen. Die Punkte zeigen die Live-Werte."],
  vaillant_hint: ["In scheduled mode, changing the room target can be temporary.", "Im Zeitprogramm kann ein geänderter Raumwunsch vorübergehend gelten."],
  model: ["Curve model", "Kurvenmodell"],
  heading: ["Title", "Titel"],
  monitor: ["Monitoring only", "Nur Anzeige"],
  writing: ["Allow editing curve settings", "Ändern der Kurveneinstellungen erlauben"],
};
const locale = hass => hass?.locale?.language || hass?.language || "en";
const label = (hass, key) => labels[key][locale(hass).startsWith("de") ? 1 : 0];
const numeric = value => typeof value === "number" || (typeof value === "string" && value.trim())
  ? Number(value) : NaN;
const finite = Number.isFinite;
function valueOf(entity, key, hass) {
  if (!entity || ["unavailable", "unknown"].includes(entity.state)) return NaN;
  if (key === "correction") {
    const value = numeric(entity.state);
    return Math.abs(value) <= 4 ? value : NaN;
  }
  const climate = entity.entity_id.startsWith("climate.");
  const unit = climate ? hass.config?.unit_system?.temperature : entity.attributes?.unit_of_measurement;
  if (key !== "slope" && unit && unit !== "°C") return NaN;
  return numeric(climate ? entity.attributes?.temperature : entity.state);
}

function curveAvailable(model, values) {
  if (!definitions[model].length || !definitions[model].every(key => finite(values[key]))) return false;
  if (model === "vaillant") return values.slope >= 0;
  return values.start > values.design_outdoor && values.design_flow >= values.base;
}

function calculateFlow(model, outdoor, values) {
  if (model === "vaillant") {
    const flow = values.room + 2.55 * Math.pow(Math.max(0, values.slope * (values.room - outdoor)), 0.78);
    return finite(values.minimum) ? Math.max(values.minimum, flow) : flow;
  }
  const fraction = Math.max(0, Math.min(1, (values.start - outdoor) / (values.start - values.design_outdoor)));
  const span = values.design_flow - values.base;
  // BM-2 temperature adjustment is a factor, not a direct offset in degrees.
  const adjustment = finite(values.correction) ? values.correction / 10 : 0;
  return values.base + (fraction + adjustment) * span;
}

const styles = `
  :host{display:block}main{padding:18px;--curve:#118778;--draft:#ad6d10;--measured:#328dd0}
  h2{font-size:21px;margin:0 0 4px}p,small{color:var(--secondary-text-color);line-height:1.45}
  p{margin:4px 0 10px}small{display:block;margin-top:8px}svg{display:block;width:100%;height:auto;color:var(--secondary-text-color)}
  svg text{fill:currentColor;font:13px sans-serif}.grid{stroke:currentColor;opacity:.22}
  .controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:12px;margin:14px 0}
  label{display:grid;gap:6px;font-weight:600}input{box-sizing:border-box;width:100%;padding:9px;border:1px solid var(--divider-color);
  border-radius:8px;background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit}
  button{border:0;border-radius:20px;padding:9px 15px;font:inherit;cursor:pointer;background:var(--primary-color);color:var(--text-primary-color,white)}
  button:disabled{opacity:.5;cursor:default}#reset{background:transparent;color:var(--primary-text-color)}
  .legend{font-size:13px;display:flex;flex-wrap:wrap;gap:6px 14px;list-style:none;padding:0;margin:0}
  li b{margin-right:4px}#status{margin-top:8px}[hidden]{display:none!important}
  @media(prefers-color-scheme:dark){main{--curve:#23b9a5;--draft:#eba844;--measured:#52baff}}
`;

class HeatCurvePanel extends HTMLElement {
  static getConfigElement() { return document.createElement(`${tag}-editor`); }
  static getStubConfig() { return { model: "monitor" }; }
  getCardSize() { return 7; }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }

  setConfig(config) {
    const model = config.model ?? "monitor";
    if (!Object.hasOwn(definitions, model)) throw new Error("Unknown heating curve model");
    this.config = { ...config, model };
    this.draft = {};
    this.baseline = {};
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    root.innerHTML = `<ha-card><style>${styles}</style><main><h2 id="heading"></h2>
      <p id="live"></p><svg id="plot" viewBox="0 0 420 252" role="img"></svg>
      <ul class="legend" id="legend"></ul><div class="controls" id="controls"></div>
      <div id="actions" hidden><button id="apply" type="button"></button>
      <button id="reset" type="button"></button></div><p id="status" role="status" hidden></p>
      <small id="hint"></small></main></ha-card>`;
    for (const key of this.settings()) {
      const wrapper = document.createElement("label");
      const name = document.createElement("span");
      const input = document.createElement("input");
      input.id = key;
      input.type = "number";
      input.inputMode = "decimal";
      input.required = true;
      input.addEventListener("input", () => {
        if (!Object.hasOwn(this.draft, key)) this.baseline[key] = this.read()[key];
        this.draft[key] = input.value;
        this.message = "";
        this.update();
      });
      wrapper.append(name, input);
      this.el("controls").append(wrapper);
    }
    this.el("reset").onclick = () => {
      this.draft = {};
      this.message = "";
      this.update();
    };
    this.el("apply").onclick = () => this.apply();
    this.message = "";
    this.update();
  }

  el(id) { return this.shadowRoot.getElementById(id); }
  set hass(hass) {
    const previous = this.home;
    this.home = hass;
    if (!this.config) return;
    if (previous?.locale === hass.locale && previous?.language === hass.language &&
      Object.keys(labels).every(key => previous?.states?.[this.config[key]] === hass.states[this.config[key]])) return;
    this.update();
  }
  entity(key) { return this.home?.states[this.config[key]]; }
  settings() {
    const { model, correction } = this.config;
    return model === "wolf" && correction ? [...definitions.wolf, "correction"] : definitions[model];
  }
  text(key) { return label(this.home, key); }
  format(value, digits = 1) {
    return finite(value) ? value.toLocaleString(locale(this.home), { maximumFractionDigits: digits }) : "—";
  }
  read() {
    const wolf = this.config.model === "wolf";
    const keys = ["outdoor", "target", "actual", "minimum", ...this.settings()];
    const values = Object.fromEntries(keys.map(key => [key, valueOf(this.entity(key), key, this.home)]));
    if (wolf && this.config.target === this.config.design_flow) values.target = NaN;
    return values;
  }

  update() {
    const { model, allow_edit: editable } = this.config;
    const live = this.read();
    const keys = this.settings();
    const next = { ...live };
    for (const key of keys) {
      const entity = this.entity(key);
      const attrs = entity?.attributes ?? {};
      const domain = entity?.entity_id?.split(".")[0];
      const number = domain === "number" || domain === "input_number";
      const climate = domain === "climate" && key === "room";
      const [min, max, step] = (climate ? ["min_temp", "max_temp", "target_temp_step"] : ["min", "max", "step"])
        .map(name => numeric(attrs[name]));
      const input = this.el(key);
      const degrees = key !== "slope" && key !== "correction";
      input.parentElement.firstElementChild.textContent = this.text(key) + (degrees ? " (°C)" : "");
      input.parentElement.hidden = editable !== true || (!number && !climate);
      input.min = finite(min) ? String(key === "correction" ? Math.max(-4, min) : min) : "";
      input.max = finite(max) ? String(key === "correction" ? Math.min(4, max) : max) : "";
      input.step = finite(step) && step > 0 ? String(step) : "any";
      input.disabled = !!this.busy || !finite(live[key]) || !finite(min) || !finite(max);
      const value = this.draft[key] ?? (finite(live[key]) ? String(live[key]) : "");
      if (input.value !== value) input.value = value;
      next[key] = numeric(value);
    }
    const dirty = Object.keys(this.draft);
    const changed = dirty.filter(key => next[key] !== live[key]);
    const valid = dirty.every(key => finite(next[key]) && this.el(key).checkValidity());
    const visibleEditors = keys.some(key => !this.el(key).parentElement.hidden);
    const canPreview = changed.length > 0 && valid && curveAvailable(model, next);
    this.el("heading").textContent = this.config.title || this.text("title");
    this.el("actions").hidden = !visibleEditors;
    this.el("controls").hidden = !visibleEditors;
    this.el("apply").disabled = !!this.busy || !canPreview || changed.some(key => this.el(key).disabled);
    this.el("reset").disabled = !!this.busy || !dirty.length;
    for (const key of ["apply", "reset"]) this.el(key).textContent = this.text(key);
    const note = this.message || (dirty.length && !valid || changed.length && !canPreview ? "invalid" : "");
    this.el("status").hidden = !note;
    this.el("status").textContent = note ? this.text(note) : "";
    const readings = ["outdoor", "target", "actual", "minimum"].filter(key => this.config[key] &&
      !(model === "wolf" && key === "target" && this.config.target === this.config.design_flow));
    const items = readings.map(key => `${this.text(key)} ${this.format(live[key])}${finite(live[key]) ? " °C" : ""}`);
    if (model === "wolf" && this.config.correction) {
      items.push(`${this.text("correction")} ${this.format(live.correction)}`);
      if (finite(live.outdoor) && finite(live.correction) && curveAvailable(model, live)) {
        items.push(`${this.text("calculated")} ${this.format(calculateFlow(model, live.outdoor, live))} °C`);
      }
      if (canPreview && finite(live.outdoor) && finite(next.correction)) {
        items.push(`${this.text("preview_flow")} ${this.format(calculateFlow(model, live.outdoor, next))} °C`);
      }
    }
    this.el("live").textContent = items.join(" · ") || this.text("waiting");
    this.el("hint").textContent = readings.length || keys.some(key => this.config[key])
      ? [model !== "monitor" ? this.text("hint") : "", model === "vaillant" && visibleEditors ? this.text("vaillant_hint") : ""].filter(Boolean).join(" ")
      : "";
    if (model === "wolf" && this.config.correction && !finite(live.correction)) {
      this.el("hint").textContent += ` ${this.text("correction_missing")}`;
    }
    this.draw(live, canPreview ? next : null);
  }

  draw(live, draft) {
    const { model } = this.config;
    const hasCurve = curveAvailable(model, live);
    const marks = ["target", "actual"].filter(key => finite(live.outdoor) && finite(live[key]));
    const legend = this.el("legend");
    const entries = [
      ...(hasCurve ? [["saved", "━", "--curve"]] : []),
      ...(draft ? [["preview", "┅", "--draft"]] : []),
      ...(finite(live.minimum) ? [["minimum", "┄"]] : []),
      ...marks.map(key => key === "actual" ? [key, "○", "--measured"] : [key, "●"]),
    ];
    legend.replaceChildren(...entries.map(([key, symbol, color]) => {
      const item = document.createElement("li");
      const marker = document.createElement("b");
      marker.setAttribute("aria-hidden", "true");
      if (color) marker.style.color = `var(${color})`;
      marker.textContent = symbol;
      item.append(marker, this.text(key));
      return item;
    }));
    const plot = this.el("plot");
    plot.hidden = !entries.length && model === "monitor";
    plot.setAttribute("aria-label", `${this.text("target")} / ${this.text("actual")} · ${this.text("outdoor")}`);
    const axis = [live.outdoor];
    if (model === "wolf" && hasCurve) axis.push(live.design_outdoor, live.start);
    if (model === "wolf" && draft) axis.push(draft.design_outdoor, draft.start);
    const low = Math.floor(Math.min(-20, ...axis.filter(finite)) / 5) * 5;
    const high = Math.ceil(Math.max(25, ...axis.filter(finite)) / 5) * 5;
    const samples = values => Array.from({ length: 81 }, (_, i) => {
      const outdoor = low + (high - low) * i / 80;
      return [outdoor, calculateFlow(model, outdoor, values)];
    });
    const savedPoints = hasCurve ? samples(live) : [];
    const previewPoints = draft ? samples(draft) : [];
    const ys = [...savedPoints, ...previewPoints].map(([, value]) => value)
      .concat([live.minimum, ...marks.map(key => live[key])]).filter(finite);
    const bottom = Math.floor((Math.min(10, ...ys) - 2) / 5) * 5;
    const top = Math.ceil((Math.max(50, ...ys) + 2) / 5) * 5;
    const x = outdoor => 45 + (outdoor - low) * 359 / (high - low);
    const y = flow => 207 - (flow - bottom) * 179 / (top - bottom);
    const ticks = (min, max) => Array.from({ length: 5 }, (_, i) => min + (max - min) * i / 4);
    const gridY = ticks(bottom, top).map(v => `<line class="grid" x1="45" x2="404" y1="${y(v)}" y2="${y(v)}"/>
      <text x="38" y="${y(v) + 4}" text-anchor="end">${this.format(v)}</text>`).join("");
    const gridX = ticks(low, high).map(v => `<text x="${x(v)}" y="225" text-anchor="middle">${this.format(v)}</text>`).join("");
    const line = (points, color, dash = "") => points.length ? `<polyline fill="none" stroke="var(${color})"
      stroke-width="3" stroke-dasharray="${dash}" points="${points.map(([outdoor, flow]) => `${x(outdoor)},${y(flow)}`).join(" ")}"/>` : "";
    const minimum = finite(live.minimum) ? `<line x1="45" x2="404" y1="${y(live.minimum)}" y2="${y(live.minimum)}" stroke="currentColor" stroke-dasharray="5 5"/>` : "";
    const marker = (key, style) => marks.includes(key) ? `<circle cx="${x(live.outdoor)}" cy="${y(live[key])}" ${style}><title>${this.text(key)} ${this.format(live[key])} °C</title></circle>` : "";
    plot.innerHTML = `<text x="45" y="16">°C</text>${gridY}${gridX}${minimum}
      ${line(savedPoints, "--curve")}${line(previewPoints, "--draft", "6 3")}
      ${marker("actual", 'r="8" fill="none" stroke="var(--measured)" stroke-width="2.5"')}
      ${marker("target", 'r="5" fill="var(--primary-text-color)"')}
      <text x="225" y="245" text-anchor="middle">${this.text("outdoor")} (°C)</text>`;
    const hint = this.el("hint");
    if (!hasCurve && model !== "monitor") hint.textContent += ` ${this.text("unavailable")}`;
  }

  async apply() {
    if (this.el("apply").disabled) return;
    const live = this.read();
    const changes = Object.entries(this.draft).map(([key, value]) => [key, numeric(value)])
      .filter(([key, value]) => value !== live[key]);
    if (changes.some(([key]) => live[key] !== this.baseline[key])) {
      this.message = "conflict";
      this.update();
      return;
    }
    const home = this.home;
    const config = this.config;
    const intermediate = { ...live };
    const ordered = [];
    // Keep every intermediate WOLF curve valid when both endpoints move.
    while (changes.length) {
      const index = changes.findIndex(([key, value]) => curveAvailable(config.model, { ...intermediate, [key]: value }));
      if (index < 0) {
        this.message = "invalid";
        this.update();
        return;
      }
      const [[key, value]] = changes.splice(index, 1);
      intermediate[key] = value;
      ordered.push([key, value, config[key]]);
    }
    this.busy = true;
    this.message = "sending";
    this.update();
    try {
      for (const [key, value, entity_id] of ordered) {
        if (this.config !== config) break;
        const domain = entity_id.split(".")[0];
        const climate = domain === "climate";
        await home.callService(domain, climate ? "set_temperature" : "set_value",
          climate ? { temperature: value } : { value }, { entity_id });
        if (this.config === config) delete this.draft[key];
      }
      if (this.config === config) this.message = "sent";
    } catch {
      if (this.config === config) this.message = "failed";
    } finally {
      this.busy = false;
      this.update();
    }
  }
}

class HeatCurveEditor extends HTMLElement {
  setConfig(config) {
    this.config = config;
    if (!this.form) {
      this.form = document.createElement("ha-form");
      this.form.computeLabel = field => label(this.home, { allow_edit: "writing", title: "heading" }[field.name] ?? field.name);
      this.form.addEventListener("value-changed", event => {
        event.stopPropagation();
        const values = event.detail.value;
        this.config = { ...this.config, ...values };
        for (const field of this.form.schema) {
          if (values[field.name] == null || values[field.name] === "") delete this.config[field.name];
        }
        this.renderForm();
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this.config }, bubbles: true, composed: true }));
      });
      this.append(this.form);
    }
    this.renderForm();
  }
  set hass(hass) {
    const languageChanged = locale(this.home) !== locale(hass);
    this.home = hass;
    if (!this.form) return;
    this.form.hass = hass;
    if (languageChanged) this.renderForm();
  }
  renderForm() {
    const model = this.config.model || "monitor";
    const entityField = (name, domain) => ({ name, selector: { entity: { filter: [{ domain }] } } });
    const readable = ["sensor", "number", "input_number"];
    const schemaKey = `${model}:${locale(this.home)}`;
    if (schemaKey !== this.schemaKey) {
      this.schemaKey = schemaKey;
      this.form.schema = [
        { name: "title", selector: { text: {} } },
        { name: "model", selector: { select: { options: [
          { value: "monitor", label: label(this.home, "monitor") },
          { value: "vaillant", label: "Vaillant" },
          { value: "wolf", label: "WOLF BM-2" },
        ] } } },
        ...["outdoor", "target", "actual"].map(key => entityField(key, readable)),
        ...(model === "wolf" ? [] : [entityField("minimum", readable)]),
        ...definitions[model].map(key => entityField(key, key === "room" ? [...readable, "climate"] : readable)),
        ...(model === "wolf" ? [entityField("correction", readable)] : []),
        ...(model === "monitor" ? [] : [{ name: "allow_edit", selector: { boolean: {} } }]),
      ];
    }
    this.form.hass = this.home;
    this.form.data = { ...this.config, model };
  }
}

if (!customElements.get(tag)) {
  customElements.define(tag, HeatCurvePanel);
  customElements.define(`${tag}-editor`, HeatCurveEditor);
  window.customCards ??= [];
  window.customCards.push({
    type: tag,
    name: "Heating Curve Panel",
    description: "Preview heating curves and compare live target and measured flow temperatures.",
    preview: false,
  });
}

export { calculateFlow, curveAvailable };

