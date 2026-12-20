# Heating Curve Panel

A Home Assistant dashboard card for comparing a heat pump's configured heating curve with its current target and measured flow temperatures. Choose the entities in the visual card editor. The card runs in the Home Assistant frontend and uses your existing integration.

![WOLF BM-2 curve with a draft preview and live flow markers, rendered with example data](preview.svg)

| Model | Curve settings |
| --- | --- |
| Vaillant | Slope, target room temperature and optional minimum flow |
| WOLF BM-2 | Base flow temperature, curve start, design outdoor temperature and flow at design outdoor temperature |
| Monitoring only | Outdoor temperature and live target and measured flow temperatures |

The solid dot is the controller's live target and the ring is the measured flow. Both use the current outdoor temperature. The two markers remain distinguishable when their values coincide. The configured and preview curves are estimates. Controller features such as room compensation, heating schedules and operating modes can affect the actual target.

The Vaillant approximation uses the room target plus `2.55 × max(0, slope × (room target − outdoor))^0.78`, with the configured minimum applied when supplied. The BM-2 model is a straight line between its two configured endpoints and holds the endpoint temperatures beyond them. The optional WOLF `correction` entity supplies the controller's adjustment factor from −4 to +4. The card adds `(design flow − base flow) × correction / 10` to the curve to show the calculated flow in normal heating. See the [WOLF BM-2 manual](https://www.manualslib.de/manual/1008092/Wolf-Bm-2-Ab-Fw-2-80.html?page=82). Match the outside-temperature sensor to the one your controller uses. The card expects temperature values and writable temperature ranges in **degrees Celsius**.

## Installation

[Open Heating Curve Panel in Home Assistant Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=blackhead1981&repository=lovelace-heat-curve&category=plugin)

In Home Assistant, open **Settings → Marketplace** and add this repository from its GitHub link as a **Dashboard**. Install **Heating Curve Panel**, reload Home Assistant, then add the card from the dashboard's card picker. If you use an older Home Assistant version with HACS, add the same URL under **Custom repositories → Dashboard**. In a YAML-mode resource setup, register the downloaded JavaScript as a module using the path shown by your installation.

For manual installation, copy `heat-curve.js` into `config/www/` and register `/local/heat-curve.js` as a JavaScript module under **Settings → Dashboards → Resources**.

## Configuration

Choose a model and map the entities. Curve and temperature fields accept sensors or numeric entities. The Vaillant room target also accepts a climate entity and reads its target temperature attribute. Map the live target and measured flow to the same circuit or measurement location when possible.

Enable **Allow editing curve settings** to show controls for writable entities. The editable domains are `number`, `input_number` and, for the Vaillant room target, `climate`. You can preview changes locally and send them with **Apply**. The card respects the entity's minimum, maximum and step. If several settings change, Home Assistant receives separate service calls. The card can therefore report a failure after another setting was already accepted. A Vaillant room target changed through a climate entity may be a temporary override in scheduled mode.

For WOLF BM-2, a writable `correction` entity also adds a temperature-adjustment control with a range of −4 to +4, constrained by the entity's limits. The preview shows the adjusted curve and the calculated flow at the current outdoor temperature. A sensor can supply the correction for display.

### Vaillant example

```yaml
type: custom:heat-curve-panel
model: vaillant
outdoor: sensor.heating_outdoor_temperature
target: sensor.circuit_flow_target
actual: sensor.circuit_flow_measured
slope: number.circuit_heating_curve
room: climate.heating_zone
minimum: number.circuit_minimum_flow_temperature
allow_edit: true
```

### WOLF BM-2 example

```yaml
type: custom:heat-curve-panel
model: wolf
outdoor: sensor.heating_circuit_averaged_outdoor_temperature
target: sensor.heating_circuit_flow_target
actual: sensor.heating_circuit_flow_temperature
base: number.heating_curve_base
start: number.heating_curve_start
design_outdoor: number.heating_curve_design_outdoor_temperature
design_flow: number.heating_curve_design_flow_temperature
correction: number.heating_circuit_temperature_adjustment
allow_edit: false
```

Replace the example IDs with your own. The `outdoor`, `target`, `actual` and `minimum` readings can be omitted individually. To use the card on another controller with available temperature readings, use `model: monitor` and map the three live readings.

## Development

The card is a standalone JavaScript module with no build step. Run `node --test test/*.test.mjs` with Node.js 22.

