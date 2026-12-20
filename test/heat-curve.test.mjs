import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};
globalThis.window = {};
const elements = new Map();
globalThis.customElements = {
  get: tag => elements.get(tag),
  define: (tag, element) => elements.set(tag, element),
};
const { calculateFlow, curveAvailable } = await import("../heat-curve.js");
const Card = elements.get("heat-curve-panel");

test("Vaillant minimum and room target influence the preview", () => {
  const values = { slope: 0.6, room: 20, minimum: 25 };
  assert.equal(calculateFlow("vaillant", 22, values), 25);
  assert.ok(calculateFlow("vaillant", 0, values) > 25);
  assert.ok(calculateFlow("vaillant", 0, { ...values, room: 22 }) > calculateFlow("vaillant", 0, values));
});

test("WOLF preview interpolates and holds the endpoints", () => {
  const values = { base: 25, start: 20, design_outdoor: -10, design_flow: 40 };
  assert.equal(calculateFlow("wolf", 25, values), 25);
  assert.equal(calculateFlow("wolf", 5, values), 32.5);
  assert.equal(calculateFlow("wolf", -20, values), 40);
  assert.equal(curveAvailable("wolf", { ...values, start: -10 }), false);
  assert.equal(curveAvailable("wolf", { ...values, design_flow: 24 }), false);
});

test("WOLF temperature adjustment scales with the flow temperature span", () => {
  const values = { base: 25, start: 25, design_outdoor: -14, design_flow: 45 };
  const outside = 5.2;
  const base = calculateFlow("wolf", outside, values);
  assert.equal(calculateFlow("wolf", outside, { ...values, correction: -3 }), base - 6);
  assert.equal(calculateFlow("wolf", 25, { ...values, correction: 2 }), 29);
});

test("WOLF design flow is never used as the live target", () => {
  const card = new Card();
  const entity = { entity_id: "number.design", state: "45" };
  card.config = { model: "wolf", design_flow: entity.entity_id, target: entity.entity_id };
  card.home = { states: { [entity.entity_id]: entity } };
  assert.equal(card.read().design_flow, 45);
  assert.ok(Number.isNaN(card.read().target));
});

test("a draft WOLF adjustment changes only the preview until Apply", async () => {
  const card = new Card();
  const calls = [];
  const correction = {
    entity_id: "number.adjustment",
    state: "-3",
    attributes: { min: -4, max: 4, step: 0.5 },
  };
  card.config = { model: "wolf", allow_edit: true, correction: correction.entity_id };
  card.home = {
    states: { [correction.entity_id]: correction },
    callService: async (...args) => calls.push(args),
  };
  card.read = () => ({ base: 25, start: 25, design_outdoor: -14, design_flow: 45, outdoor: 5.2, correction: -3 });
  const nodes = new Map();
  card.el = id => {
    if (!nodes.has(id)) nodes.set(id, { parentElement: { firstElementChild: {} }, checkValidity: () => true });
    return nodes.get(id);
  };
  let graph;
  card.draw = (live, preview) => { graph = { live, preview }; };
  card.baseline = { correction: -3 };
  card.draft = { correction: "-2.5" };
  card.update();
  assert.equal(card.el("correction").min, "-4");
  assert.equal(card.el("correction").max, "4");
  assert.equal(card.el("correction").step, "0.5");
  assert.equal(graph.live.correction, -3);
  assert.equal(graph.preview.correction, -2.5);
  assert.deepEqual(calls, []);
  await card.apply();
  assert.deepEqual(calls, [["number", "set_value", { value: -2.5 }, { entity_id: "number.adjustment" }]]);
});

test("Apply orders WOLF changes so intermediate endpoints remain valid", async () => {
  const card = new Card();
  const sent = [];
  card.config = { model: "wolf", design_outdoor: "number.cold", start: "number.warm" };
  card.draft = { design_outdoor: "12", start: "15" };
  card.baseline = { design_outdoor: -5, start: 10 };
  card.read = () => ({ ...card.baseline, base: 25, design_flow: 40 });
  card.el = () => ({ disabled: false });
  card.update = () => {};
  card.home = { callService: async (...args) => sent.push(args) };
  await card.apply();
  assert.deepEqual(sent, [
    ["number", "set_value", { value: 15 }, { entity_id: "number.warm" }],
    ["number", "set_value", { value: 12 }, { entity_id: "number.cold" }],
  ]);
  assert.deepEqual(card.draft, {});
});

test("Apply refuses a draft when an edited setting has changed externally", async () => {
  const card = new Card();
  card.config = { model: "vaillant", slope: "number.slope" };
  card.draft = { slope: "0.7" };
  card.baseline = { slope: 0.5 };
  card.read = () => ({ slope: 0.6, room: 20 });
  card.el = () => ({ disabled: false });
  card.update = () => {};
  card.home = { callService: async () => assert.fail("Unexpected service call") };
  await card.apply();
  assert.equal(card.message, "conflict");
  assert.deepEqual(card.draft, { slope: "0.7" });
});

