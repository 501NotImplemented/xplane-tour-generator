# Fly

The tour you are flying, the next leg, and the link to X-Plane.

[Help home](README.md) · [Plan](plan.md) · [Tours](tours.md) · **Fly** ·
[Logbook](logbook.md) · [Airport database](airport-database.md) ·
[Settings](settings.md)

![Fly: the next leg of the Alpine loop](images/tabs/fly.jpg)

- **The tour** and how many legs are flown. Pick one with **Fly this
  tour** on its page under [Tours](tours.md); **Open tours** gets you
  there when none is active.
- **The next leg** in large type: from and to, distance, magnetic course,
  flight time and the alternates with their distance and bearing.
- **Fly this leg** puts your aircraft at the departure in X-Plane, at a
  parking spot that suits it (the first parking spot, or the first
  runway, when none is suggested; you can choose another), at the
  planned time, with real weather and the flight plan loaded in the
  FMS/GPS. It needs X-Plane running with
  the app's plugin. While a flight is under way (the aircraft taxies,
  flies or rolls out after landing) it warns first: the new flight would
  end that one, recorded as broken off, so it starts only when you tick
  that the flight under way should end. While you are
  flying this very leg, the button is not shown.
  It cannot start from an airport X-Plane does not have: install its
  [downloaded scenery](plan.md#downloaded-scenery) first.
- **Then** lists the legs that come after.
- **Simulator** shows whether X-Plane is connected and whether recording
  is on. Recording starts by itself when the aircraft moves; **Switch
  recording off** stops it.

When you land, the flight is checked against the leg: a landing at the
destination ticks it off, a landing at one of the leg's alternates
counts as a diversion. Pauses, time acceleration and replays are fine.
The flight is stored even when the tour cannot be changed at that moment
(another program holds the file): the tour takes the leg's result at the
next flight or the next start of the app.

### A leg in more than one sitting

Save the flight in X-Plane as a situation while you are in the air, and
close X-Plane. The leg shows as failed for now: it has no landing. Later
start the app, keep the same tour as the one being flown, and load the
situation in X-Plane: the app sees that the flight goes on where it
stopped, joins the two parts into one flight and checks the leg when you
land. You can do this more than once in a leg.

- What you flew after saving the situation is dropped, as in X-Plane.
- The time between the two parts does not count as flight time.
- Use the same aircraft, and have the app running both when you save and
  when you go on: it can only join what it recorded.
- A flight that ended in a crash is not continued by loading a situation
  from before it.

## On a tablet, a phone or inside X-Plane

The **companion** shows the current and next leg, the destination's
runways, frequencies and weather, sights near you and the checklist. Turn
it on under [Settings → General](settings.md#general) and open the
address it gives on a device in your home network, or open it in a
window inside X-Plane (VR too).

## Online networks

To fly a leg on IVAO, use the leg's **IVAO flight plan** link on the
[tour's page](tours.md#a-tours-page).
