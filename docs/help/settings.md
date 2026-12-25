# Settings

What the app still needs, and how it works for you. Three tabs:
**General**, **Files** and **Aircraft profiles**. The language is picked
at the top right of every page.

[Help home](README.md) · [Plan](plan.md) · [Tours](tours.md) ·
[Fly](fly.md) · [Logbook](logbook.md) ·
[Airport database](airport-database.md) · **Settings**

## Getting ready

The card at the top lists what the app needs before your first tour: the
X-Plane folder, the app's plugin in X-Plane (without it flights are not
recorded) and the airport database. Optional: an openAIP key. The card
goes away once everything is done. While a needed step is left, a dot
marks the Settings tab. **Choose the folder** opens the folder dialog
right away.

If the settings file could not be read at start (cut short by a crash,
say), the settings start over from the defaults and the card says so.
The old file is kept beside the new one as `settings.json.bad-<date>`
in `%APPDATA%\XTourGenerator\`: set the X-Plane folder and your other
choices again, or copy them from it.

## General

![Settings → General](images/tabs/settings-general.jpg)

- **Theme**: as in Windows, day or night.
- **Route score**: how much each part of the score counts when the
  planner orders its candidates (leg lengths, variety of runways,
  scenery, small airfields, alternates, spread over the region, daylight,
  sights). 0 turns a part off; 1 is the balanced default. **Surprise me**
  uses the same weights, and a saved tour keeps the weights it was made
  with. **Back to balanced** resets them.
- **Data sources**: an **openAIP key** adds VFR reporting points and
  airspaces to the briefings. The key is free (sign up at openaip.net,
  then Profile → API Clients) and stays on your computer.
- **Companion**: a read-only page for a tablet or phone on your home
  network with the current and next leg, the destination, its weather and
  your checklist. Off by default.
- **Application**: the version and how long the app has been running.

## Files

![Settings → Files](images/tabs/settings-files.jpg)

- **X-Plane folder**: found by itself from X-Plane's installer. Choose
  another when you have several copies of X-Plane. The app starts using
  the new folder at once: it writes the plugin's connection file there
  and reads its airports, no restart needed.
- **X-Plane logbook**: empty means the logbooks in X-Plane's
  `Output/logbooks` folder. Give a file or a folder when you keep the
  logbook elsewhere, a backup copy for example.
- **Folder of aircraft profiles**: every Little Navmap `.lnmperf` file
  in it and its subfolders becomes an aircraft profile, read again when
  the file changes.
- **Downloaded scenery**: folders with scenery you have downloaded but
  not installed. **Choose a folder…** and the app finds the airports in
  its packs: unpacked, ZIP, RAR and 7z. It only reads; nothing is changed,
  unpacked or installed. RAR needs WinRAR or 7-Zip on the computer.
  - A large folder takes a few minutes the first time; you can keep
    working. **Read again** opens only the packs that are new or changed.
  - Under the folder are the airports found with their packs, the files
    that **could not be read** and why (damaged, a password, an installer,
    a missing part), and the packs without airports.
  - When its drive is not connected, what was read before is kept.
  - **Remove from the list** forgets the folder; the files stay.

  What tours do with these airports is in
  [Plan → Downloaded scenery](plan.md#downloaded-scenery).

## Aircraft profiles

![Settings → Aircraft profiles](images/tabs/settings-aircraft-profiles.jpg)

Fuel and speed for your aircraft, used by the [ferry planner](plan.md#ferry)
and by tours that check runways against your aircraft.

- **Import a Little Navmap file (.lnmperf)**. Little Navmap keeps the
  profile it collects in flight in
  `%APPDATA%\ABarthel\little_navmap_collected.lnmperf`.
- **New profile** to type the values in: class, ICAO type, usable fuel,
  cruise speed and fuel flow. Nothing is filled in for you: a value left
  empty stays missing.
- **Edit** or **Remove** a profile.

Pick a profile once under **My aircraft** and planning, the ferry and
the tour list all use it.
