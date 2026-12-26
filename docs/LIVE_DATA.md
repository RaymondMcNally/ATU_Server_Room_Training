# Live data: readings on the devices in a room

Select a device and the viewer shows what its sensors read, on a label in the room and in the panel, in all three views
(training model, combined, 3D scan) and on the wrist panel in VR. **Live data** colours every device by its temperature and
lists those outside their limits. `viewer/index.html?live=1` opens with it on.

Every reading is **simulated** until its sensor is given an address. The two are always marked: *Simulated*, or *Live* with the
time of the reading. A sensor with an address never falls back to a simulated value: if it can't be read, it shows
*No data* and why. Live data is off in games and during a scenario, because the sensors know nothing of their faults.

## Connecting a real system
A web page can't talk to plant or servers itself, and GitHub Pages can't reach ATU's network, so real readings need the site
to be run from a computer on the same network as the system: **Start Server Rooms (Mac).command** or **(Windows).bat**.
The public site always shows simulated readings.

1. Copy `docs/live-data.example.json` to `live-data.json` in the site folder (beside `index.html`).
2. Find the sensor's name: select the device; it is under the chart, such as `DEV_A2_U24.inlet`.
3. Put the name and its address under the room. Remove the examples you aren't using.
4. Check it: `python3 tools/live_data.py` reads every address once and prints the value, or what went wrong.
5. Start the site. Later changes to `live-data.json` are picked up within a few seconds.

The first example needs no equipment: it puts Sligo's outdoor temperature, from a public weather service, on one server.

### Addresses
| System | Address |
|---|---|
| Web API that answers in JSON | `https://host/path#where.the.value.is` |
| Server management controller (Redfish) | `https://host/redfish/v1/Chassis/<id>/Thermal#Temperatures.Name=<sensor>.ReadingCelsius` |
| Modbus TCP | `modbus://host:502/<unit>/<holding or input>/<register>?type=int16` |

- After the `#` is the way to the value in the reply: names and list positions joined by dots (`rooms.0.temp`), or
  `Name=Inlet Temp` to pick from a list by name. `<id>` is `System.Embedded.1` on Dell and often `1` on others.
- Modbus types: `int16`, `uint16`, `int32`, `uint32`, `float32`; add `&words=swapped` if the low word comes first. Registers
  count from 0, so one that a manual calls 40041 is `holding/40`.
- To convert a value: `{"address": "...", "scale": 0.1, "offset": 0}`.
- `every` is the seconds between readings (at least 2). However many people are watching, each system is asked once.
- **BACnet, SNMP and MQTT** are not built in yet. Many building management systems can also offer the value as Modbus or a web
  API. A new kind needs one function in `tools/live_data.py`.

### Logins and safety
- It only reads. It has no code to write to a system, but ask for a **read-only account** all the same.
- `logins` is by host. A refused login is not tried again until the file changes, so it can't lock an account.
- `cert`: management controllers usually have a certificate of their own making. Save it from the browser as a `.pem` file, give
  its path, and only that certificate is trusted.
- `live-data.json` is left out of the repository by `.gitignore` and the site won't serve it. Don't put its contents
  anywhere public. Anyone who can open the site on that computer can see the readings, not the addresses.

## What each device measures: `sensors.json`
In the room's folder, named by `"sensors"` in `room.json`. A room without it has no Live data button.

- `kinds` gives the sensors for each kind of device: `server`, `enclosure`, `switch`, `ups`, `battery`, `appliance`,
  `patch`, `shelf`. `objects` does the same for single objects by their ID, and wins; `[]` means none.
- Each sensor has an `id`, `name`, `unit`, and `normal` and `limit` as `[lowest, highest]` (`null` for none). Outside `normal` it
  needs attention; outside `limit` it is an alarm. `decimals` is optional (1).
- `sim` is the simulation: a `typical` value, how far it may `swing` either way, and how much a `fault` adds. Two devices
  at a time overheat, over ten minutes. Without `sim`, a sensor shows *No data* until it has an address.
- `scale` is the range of the heat map's colours, in °C. A device is coloured by its first sensor in °C.
- Nothing here is only for temperature. In a boiler room an object could have
  `{"id": "flow", "name": "Flow", "unit": "m³/h", "normal": [8, 15], "limit": [5, 18], "sim": {"typical": 12, "swing": 2}}`.

**Check the limits before relying on them.** The air inlet's are from the ASHRAE guidelines (18 to 27 °C recommended, 15 to 32 °C
allowed for class A1). The others are placeholders.
