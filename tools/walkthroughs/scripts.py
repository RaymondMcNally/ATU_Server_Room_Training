"""What happens in each walkthrough, and what its captions say. film.py plays these.

Every step is one caption: f.step(text, action, more=...). The text is shown in the video and is also the written step on the
Walkthroughs page, where `more` adds the reason. SEED picks the run, so the same device fails every time it is filmed."""


async def geo(f, did):
    d = await f.ev(f"(()=>{{const d=__api.net().byId.get('{did}'); return {{c:d.center,s:d.size,n:d.front_normal[2]<0?-1:1,h:d.hostname}}}})()")
    d['x'], d['y'], d['z'] = d['c']; d['front'] = d['z'] + d['n'] * d['s'][2] / 2; d['by'] = .92 + d['s'][1] / 2; d['bz'] = d['z'] + d['n'] * .95; d['bf'] = d['bz'] + d['n'] * d['s'][2] / 2
    return d


def orbit(k):
    """slow move across the room behind the title"""
    return [4.5 - 1.2 * k, 1.75 - .1 * k, 6.3 - .1 * k], [.9 - .1 * k, 1.0, 3.2]


async def start(f, sid, seed, name):
    async def a():
        await f.button('#bTasks'); await f.hold(.7); await f.ev(f'(__v.seed={seed})'); await f.button(f'#scenBtnPanel button[data-s="{sid}"]')
    await f.step(f'Open Scenarios and start “{name}”.', a, more='Every run picks a different device, so the names and numbers in your run will not match the ones here.')


async def ticket(f, text, more, sec=4.2):
    async def a(): await f.hold(sec); await f.key('ticket'); await f.button('#scenModal button.on')
    await f.step(text, a, more=more)


async def find(f, host, text, more):
    await f.step(text, lambda: f.find(host), more=more)


async def label(f, text, more):
    async def a(): await f.button('#bLook'); await f.settle(); await f.hold(1.6)
    await f.step(text, a, more=more)


async def bench(f, d, text, more):
    async def a(): await f.button('#bBench'); await f.settle()
    await f.step(text, a, more=more)


async def debrief(f, text='The debrief gives your time, hints and mistakes, and what to remember.', more='Add a nickname to go on the leaderboard, or choose “Try again” to do it with a different device.', close=None):
    async def a():
        await f.hold(2.2); await f.key('debrief'); await f.to(860, 470)
        m = await f.ev("(()=>{const c=document.querySelector('#scenModal .card'); return c.scrollHeight-c.clientHeight})()")
        if m > 4: await f.scroll('#scenModal .card', m)
        await f.hold(2.4)
        if close: await close()
    await f.step(text, a, more=more)


# ---------------------------------------------------------------- 1. disk
async def raid(f):
    await f.titles(orbit); t = 'DEV_A2_U24'; d = await geo(f, t); n = d['n']
    await start(f, 'raid', 35, 'Degraded RAID array')
    await ticket(f, 'Read the ticket. It names a server and a disk, but not where the server is.', 'The alert comes from the monitoring system. “Physical Disk 0:1:6” means bay 6. The server has to stay online, so nobody is going to switch it off.')
    await find(f, d['h'], 'Look the name up in Devices, which works like the asset register.', 'Type part of the name and tap the result: the view moves to that server. Its rack and U position are in the panel.')
    await label(f, 'Check the label before you touch anything. The amber strip says this server has a fault.', '“Read label” moves in close. If the name on the front is not the name on the ticket, stop.')
    await bench(f, d, 'Put it on the workbench. It slides out on its rails and stays switched on.', 'Disks can be changed while a server is running. Switching this one off would count as a mistake.')

    async def bez(): await f.part('Front bezel'); await f.settle(); await f.cam([d['x'] - .1, d['by'] + .24, d['bf'] + n * .62], [d['x'] + .06, d['by'] - .03, d['bf']])
    await f.step('Take off the front bezel to reach the disks.', bez, more='The bezel is the front cover. It is set down on the bench beside the server.')

    async def look(): await f.cam([d['x'] + .06, d['by'] + .1, d['bf'] + n * .37], [d['x'] + .12, d['by'] - .035, d['bf']]); await f.hold(.5); await f.cam([d['x'] + .045, d['by'] + .03, d['bf'] + n * .2], [d['x'] + .085, d['by'] - .012, d['bf']]); await f.point('Drive bay 6'); await f.hold(1.5)
    await f.step('Find the disk with the amber light. It should be the bay named in the ticket: bay 6.', look, more='Two things agree here, the number in the alert and the light on the disk. Check both before you pull anything.')

    async def pull(): await f.cam([d['x'] + .06, d['by'] + .1, d['bf'] + n * .37], [d['x'] + .12, d['by'] - .035, d['bf']]); await f.part('Drive bay 6')
    await f.step('Tap it to press the release button and pull it out.', pull, more='Pull only this one. With one disk already failed, taking out a healthy disk loses all the data, and the run ends.')
    await f.step('Tap it again to fit the new disk. Its light turns green and the array starts to rebuild.', lambda: f.part('Drive bay 6'), more='The server copies the missing data onto the new disk by itself. It takes hours on a real server, but needs nothing from you.')

    async def back(): await f.part('Front bezel'); await f.settle(); await f.hold(.5); await f.button('#bBench'); await f.settle()
    await f.step('Put the bezel back on and return the server to its rack.', back, more='A server can’t go back in its rack while parts of it are still on the bench.', tail=.2)
    await debrief(f)


# ---------------------------------------------------------------- 2. power supply
async def psu(f):
    await f.titles(orbit); t = 'DEV_A2_U20'; d = await geo(f, t); n = d['n']; rear = d['z'] - n * d['s'][2] / 2
    await start(f, 'psu', 46, 'Power supply failure')
    await ticket(f, 'Read the ticket. One of a server’s two power supplies has failed, and it is running on the other.', 'There is no backup left: if the second supply goes, so does the server. The ticket asks you not to interrupt the service.')

    async def aisle():
        await f.button('#views button', 'Hot aisle'); await f.settle(); await f.hold(.6)
        await f.cam([d['x'] - .45, d['y'] + .3, rear - n * .85], [d['x'], d['y'], rear]); await f.hold(.5); await f.cam([d['x'] + .06, d['y'] + .07, rear - n * .42], [d['x'] + .1, d['y'] - .02, rear]); await f.hold(1.4)
    await f.step('Power supplies are at the back, so look from the hot aisle. One light in this rack is amber.', aisle, more='The hot aisle runs between the two rows, behind the equipment. Healthy supplies show a green light.')
    await find(f, d['h'], 'There are no name labels at the back. Find the server from the ticket in Devices.', 'Compare the U position in the panel with where you saw the amber light. They should be the same server.')
    await bench(f, d, 'Put it on the workbench. The second supply keeps it running.', 'Supplies like these can be changed while the server is on. That is why it has two.')

    async def turn():
        await f.button('#bTurn'); await f.settle(); await f.cam([d['x'] - .16, d['by'] + .36, d['bf'] + n * .66], [d['x'] + .06, d['by'] - .06, d['bf'] - n * .02])
    await f.step('Turn it around to reach the back.', turn, more='On the bench you work on the server from any side.')

    async def look(): await f.cam([d['x'] - .15, d['by'] + .13, d['bf'] + n * .33], [d['x'] - .075, d['by'] - .035, d['bf']]); await f.point('PSU 2'); await f.hold(1.4)
    await f.step('Find the supply with the amber light: PSU 2, as the ticket says.', look, more='Pulling the other one would switch the server off, because this one is already dead.')

    async def pull(): await f.cam([d['x'] - .16, d['by'] + .36, d['bf'] + n * .66], [d['x'] + .06, d['by'] - .06, d['bf'] - n * .02]); await f.part('PSU 2')
    await f.step('Tap it to pull it out.', pull, more='On a real server you press the coloured latch and pull the handle.')
    await f.step('Tap it again to fit the spare. Its light turns green, and both supplies share the load.', lambda: f.part('PSU 2'), more='The server is protected again: either supply can now fail without anyone noticing.')
    await f.step('Return the server to its rack.', lambda: f.button('#bBench'), more='', tail=.2)
    await debrief(f)


# ---------------------------------------------------------------- 3. fan
async def fan(f):
    await f.titles(orbit); t = 'DEV_A2_U15'; d = await geo(f, t); n = d['n']
    await start(f, 'fan', 65, 'Overheating server')
    await ticket(f, 'Read the ticket. Fan 3 has stopped and the server is getting hotter.', '“RPM is 0” means the fan is not turning. The ticket says fans can be changed with the server on.')
    await find(f, d['h'], 'Find the server in Devices.', 'The ticket gives a name, never a rack. Finding the right machine is part of the job.')
    await label(f, 'Check the label. The strip along the bottom is amber on this server and blue on the healthy ones.', 'Several servers look the same. The label is the only thing that says which one this is.')
    await bench(f, d, 'Put it on the workbench. Leave it switched on.', 'The other fans keep it cool while you work, as long as you don’t take too long.')

    async def lid():
        await f.part('Top cover'); await f.settle(); f.fast = True; await f.cam([d['x'] - .02, d['by'] + .5, d['bf'] + n * .22], [d['x'] + .06, d['by'] - .02, d['bf'] - n * .28])
    await f.step('Take off the top cover.', lid, more='The cover also steers the air through the server, so it should not stay off for long.')

    async def look(): await f.cam([d['x'] - .035, d['by'] + .27, d['bf'] - n * .012], [d['x'] + .015, d['by'], d['bf'] - n * .222]); await f.point('Fan 3'); await f.hold(1.8)
    await f.step('Five fans are spinning. Fan 3 is still, and its light is amber.', look, more='A 2U server has a row of six fans across the middle. They are numbered from the left as you face the front.')

    async def lift(): await f.part('Fan 3'); await f.cam([d['x'] - .02, d['by'] + .5, d['bf'] + n * .22], [d['x'] + .06, d['by'] + .02, d['bf'] - n * .28])
    await f.step('Tap it to lift it out.', lift, more='Take out only the one that has stopped. The others are working harder to cover for it.')

    async def refit(): await f.part('Fan 3'); await f.settle(); await f.cam([d['x'] - .035, d['by'] + .3, d['bf'] + n * .03], [d['x'] + .015, d['by'], d['bf'] - n * .222])
    await f.step('Tap it again to drop in the new fan. It spins up and its light turns green.', refit, more='The server notices the new fan by itself.')

    async def back(): await f.cam([d['x'] - .02, d['by'] + .5, d['bf'] + n * .22], [d['x'] + .06, d['by'] - .02, d['bf'] - n * .28]); await f.part('Top cover'); await f.settle(); f.fast = False; await f.hold(.5); await f.button('#bBench'); await f.settle()
    await f.step('Refit the cover and return the server to its rack.', back, more='With the cover on, the air goes where it should again.', tail=.2)
    await debrief(f)


# ---------------------------------------------------------------- 4. memory
async def dimm(f):
    await f.titles(orbit); t = 'DEV_A2_U13'; d = await geo(f, t); n = d['n']
    await start(f, 'dimm', 66, 'Memory errors')
    await ticket(f, 'Read the ticket. One memory module is making errors, and the shutdown has been approved.', 'The change number matters. Nobody switches off a live server without an approved change.')
    await find(f, d['h'], 'Find the server in Devices.', '')
    await label(f, 'Check the label carefully. You are about to switch this server off.', 'Switching off the wrong server is an outage, and the run ends.')

    async def power():
        await f.cam([d['x'] + .1, d['y'] + .08, d['front'] + n * .5], [d['x'] + .1, d['y'], d['front']]); await f.part('Power button'); await f.hold(1.0)
    await f.step('Press the power button and let the lights go out. Memory is never touched while a server is running.', power, more='Disks, fans and power supplies can be changed live. Memory, processors and cards can’t: it would crash the server and could damage it.')
    await bench(f, d, 'Now put it on the workbench.', '')

    async def lid(): await f.part('Top cover'); await f.settle(); await f.hold(.6); await f.part('Air shroud'); await f.settle(); await f.cam([d['x'] - .04, d['by'] + .56, d['bf'] - n * .05], [d['x'] + .05, d['by'] - .02, d['bf'] - n * .42])
    await f.step('Take off the top cover, then lift out the black air shroud.', lid, more='The shroud guides air over the processors and memory. The slots are underneath it.')

    async def look():
        q = await f.ev("__api.partPos('DIMM A3')"); x, y, z = d['x'] + n * q[0], d['by'] + q[1], d['bf'] + n * q[2]
        await f.cam([x + .03, y + .27, z + n * .2], [x + .075, y, z + n * .015]); await f.point('DIMM A3'); await f.hold(1.4)
    await f.step('Find the slot named in the ticket: A3. The A slots belong to CPU 1, on the left.', look, more='The slot names are printed on the board and on the label inside the cover.')
    await f.step('Tap the module to open the clips and seat it again.', lambda: f.part('DIMM A3'), more='A module that is not fully home is a common cause of memory errors. Do only the one in the log.')

    async def back():
        await f.cam([d['x'] - .04, d['by'] + .56, d['bf'] - n * .05], [d['x'] + .05, d['by'] - .02, d['bf'] - n * .42]); await f.part('Air shroud'); await f.settle(); await f.hold(.4); await f.part('Top cover'); await f.settle()
    await f.step('Put the shroud back first, then the cover.', back, more='Without the shroud, the processors and memory overheat.')

    async def on():
        await f.button('#bBench'); await f.settle(); await f.cam([d['x'] + .1, d['y'] + .08, d['front'] + n * .5], [d['x'] + .1, d['y'], d['front']]); await f.part('Power button')
    await f.step('Return it to the rack and press the power button. The job isn’t finished until it is running again.', on, more='The service comes back when the server has started, so this step is part of the fix.', tail=.2)
    await debrief(f)


# ---------------------------------------------------------------- 5. UPS
async def ups(f):
    await f.titles(orbit); t = 'DEV_A2_U05'; d = await geo(f, t); n = d['n']
    await start(f, 'ups', 7, 'UPS battery alarm')
    await ticket(f, 'Read the ticket. A UPS has a failed battery, but the alarm doesn’t say which one.', 'A UPS is a battery backup. It keeps the equipment running through a short power cut.')

    async def rows(): await f.button('#views button', 'Row A'); await f.settle(); await f.hold(.8); await f.cam([d['x'] - .1, .62, d['front'] + n * 1.25], [d['x'] + .1, d['y'] + .02, d['front']]); await f.hold(1.0)
    await f.step('UPS units are heavy, so they sit at the bottom of the racks. Look along each row for an amber light.', rows, more='There are two in rack A2 and one in each rack of row B.')

    async def lab(): await f.device(t); await f.hold(.4); await f.button('#bLook'); await f.settle(); await f.cam([d['x'] + .06, d['y'] + .05, d['front'] + n * .42], [d['x'] + .06, d['y'], d['front']]); await f.hold(1.4)
    await f.step('This one’s display says “Replace battery”. Its name is on the front.', lab, more='The unit below it says “Online”. They look the same, so read the display and the name.')
    await bench(f, d, 'Put it on the workbench. The equipment keeps running on mains power.', '')

    async def bez(): await f.part('Front bezel'); await f.settle(); await f.cam([d['x'] - .06, d['by'] + .28, d['bf'] + n * .62], [d['x'] + .06, d['by'] - .02, d['bf']])
    await f.step('Take off the front bezel. The two battery cartridges are behind it.', bez, more='')
    await f.step('Tap the failed cartridge, on the left, to disconnect it and pull it out.', lambda: f.part('Battery 1'), more='Real cartridges weigh several kilos. Use two hands, and never put them in general waste.')
    await f.step('Tap it again to fit the new one. The UPS tests itself and passes.', lambda: f.part('Battery 1'), more='After a real change, the UPS runs a self-test. Check the display before you leave.')

    async def back(): await f.part('Front bezel'); await f.settle(); await f.hold(1.0); await f.button('#bBench'); await f.settle()
    await f.step('Refit the bezel and return the UPS to its rack.', back, more='', tail=.2)
    await debrief(f)


# ---------------------------------------------------------------- 6. patching
async def patch(f):
    await f.titles(orbit); a, b = 'DEV_A1_U39', 'DEV_A4_U35'; p, q = 11, 37; da, db = await geo(f, a), await geo(f, b); n = da['n']
    await start(f, 'patch', 19, 'New network connection')
    await ticket(f, 'Read the ticket. A new desk needs a lead from a patch panel port to a switch port.', 'The desk’s wall socket is already wired to the back of the patch panel. The lead you add joins it to the network.')
    await find(f, da['h'], 'Find the patch panel in Devices.', 'pp-a1-u39 means a patch panel in rack A1 at U39.')

    async def one(): await f.cam([da['x'] - .03, da['y'] + .07, da['front'] + n * .36], [da['x'] + .01, da['y'] - .015, da['front']]); await f.part('Ports', p - 1); await f.hold(.8)
    await f.step(f'Tap port {p}. A lead is plugged in, and the other end is in your hand.', one, more='Ports are numbered from left to right. Count twice: the port next to it belongs to somebody else.')
    await find(f, db['h'], 'Find the switch. The lead comes with you.', 'The bar at the bottom left shows what you’re holding and where it is plugged in.')

    async def hover(): await f.cam([db['x'] + .04, db['y'] + .07, db['front'] + n * .3], [db['x'] + .08, db['y'] - .012, db['front']]); await f.point('Ports', q - 1); await f.hold(1.6)
    await f.step(f'Point at port {q}. On a switch, odd numbers are on the top row and even numbers below.', hover, more='Pointing at a free port shows the route the lead would take before you commit to it.')

    async def two(): await f.hold(1.0); await f.part('Ports', q - 1)
    await f.step('Tap it to plug in. The light beside the port comes on: the link is up.', two, more='No light would mean one of the ends is not pushed home.', tail=1.1)

    async def close(): await f.button('#scenModal button', 'Close')
    await debrief(f, close=close)

    async def whole(): await f.button('#bClose'); await f.hold(.3); await f.button('#lead button', 'Whole route'); await f.settle(); await f.hold(2.6)
    await f.step('Afterwards, “Whole route” shows where the lead runs, how long it is and which size to use.', whole, more='Leads go up the side of the rack and along the top, so they are much longer than the straight line between the two ports.')


# ---------------------------------------------------------------- 7. link
async def link(f):
    await f.titles(orbit); t = 'DEV_A4_U35'; p = 20; d = await geo(f, t); n = d['n']
    px = d['x'] + n * -.078                                                      # port 20: tenth column, bottom row
    await start(f, 'link', 15, 'Server lost its network')
    await ticket(f, f'Read the ticket. A switch port has gone down: port {p}, the last number in the interface name.', '“GigabitEthernet1/0/20” is how a switch names port 20. Whatever is plugged in there has lost its connection.')
    await find(f, d['h'], 'Find the switch in Devices.', '')

    async def look(): await f.cam([px + .03, d['y'] + .012, d['front'] + n * .17], [px + .035, d['y'] - .008, d['front']]); await f.hold(1.2); await f.point('Ports', p - 1); await f.hold(1.2)
    await f.step(f'Look closely at port {p}. There is a lead in it, but no light, and the plug sticks out.', look, more='A port with a lead in it and no light nearly always has a plug that is not pushed home. Always check this before blaming the server.')

    async def fix(): await f.hold(.8); await f.part('Ports', p - 1)
    await f.step('Tap it to push it home until it clicks. The light comes on.', fix, more='Don’t unplug it, and don’t touch the ports beside it: each one is somebody’s connection.', tail=1.1)

    async def close(): await f.button('#scenModal button', 'Close')
    await debrief(f, close=close)

    async def whole(): await f.button('#bClose'); await f.hold(.3); await f.button('#lead button', 'Whole route'); await f.settle(); await f.hold(2.4)
    await f.step('Trace the lead to see what was cut off, so you can tell the right people it is back.', whole, more='The moving dots run along the lead, and both ends are named.')


SCRIPTS = {
    'raid': {'play': raid, 'total': 11, 'poster': '06', 'title': 'Degraded RAID array', 'level': 'Beginner', 'equipment': 'Servers', 'line': 'Replace a failed disk without switching the server off or losing data.',
             'about': 'A disk has failed in a server that keeps copies of its data across several disks. It is still running, but one more failure would lose everything. The walkthrough finds the server from its name, checks it, and changes the disk with the server on.',
             'remember': ['Pull only the disk with the amber light, and only if it is the bay in the alert.', 'Never have two disks out of the same array.', 'Don’t switch the server off: these disks are made to be changed live.']},
    'psu': {'play': psu, 'total': 11, 'poster': '06', 'title': 'Power supply failure', 'level': 'Beginner', 'equipment': 'Servers', 'line': 'Find the dead power supply from the hot aisle and change it live.',
            'about': 'Servers have two power supplies so that one can fail without anyone noticing. This one has lost its spare. The walkthrough finds the amber light from the hot aisle, matches it to the server on the ticket, and changes the supply with the server running.',
            'remember': ['Find the failed supply by its light before you touch anything.', 'Pulling the good one switches the server off.', 'There are no names at the back: use the U position.']},
    'fan': {'play': fan, 'total': 11, 'poster': '07', 'title': 'Overheating server', 'level': 'Intermediate', 'equipment': 'Servers', 'line': 'Open a running server and replace the fan that has stopped.',
            'about': 'A fan has stopped and the temperature is rising. The walkthrough opens the server while it is running, finds the still fan among the six, replaces it, and closes the cover quickly so the air flows properly again.',
            'remember': ['Take out only the fan that has stopped.', 'The cover is part of the cooling: don’t leave it off.', 'Fans can be changed with the server on.']},
    'dimm': {'play': dimm, 'total': 12, 'poster': '08', 'title': 'Memory errors', 'level': 'Intermediate', 'equipment': 'Servers', 'line': 'Shut a server down safely, reseat one memory module, and bring it back.',
             'about': 'A server is logging errors from one memory module. Unlike disks and fans, memory can only be touched with the server off, so this job has an approved shutdown. The order of work matters: power off, cover, shroud, module, shroud, cover, power on.',
             'remember': ['No approved change, no shutdown.', 'Reseat exactly the module named in the log.', 'The air shroud goes back before the cover.']},
    'ups': {'play': ups, 'total': 10, 'poster': '04', 'title': 'UPS battery alarm', 'level': 'Beginner', 'equipment': 'Power', 'line': 'Work out which battery backup is alarming and replace its battery.',
            'about': 'A room sensor has heard a battery alarm, but can’t say which UPS it is. The walkthrough looks along the bottom of the racks for the amber light, reads the display, and changes the battery while the equipment carries on running from the mains.',
            'remember': ['Read the display and the name: the units look alike.', 'The load stays on mains power while you change the battery.', 'Check the self-test has passed before you leave.']},
    'patch': {'play': patch, 'total': 9, 'poster': '09', 'title': 'New network connection', 'level': 'Beginner', 'equipment': 'Network', 'line': 'Run a lead from a desk’s patch panel port to the right switch port.',
              'about': 'A new member of staff needs a network connection. The walkthrough joins the patch panel port for their desk to a switch port three racks away, checks the link light, and shows the route the lead takes through the racks.',
              'remember': ['Touch only the two ports on the ticket.', 'Odd ports are on the top row of a switch, even ports below.', 'Choose the lead length from the route, not the straight line.']},
    'link': {'play': link, 'total': 7, 'poster': '04', 'title': 'Server lost its network', 'level': 'Intermediate', 'equipment': 'Network', 'line': 'Trace a dead network port to its cause and fix it without disturbing the rest.',
             'about': 'A switch reports that one of its ports has gone down. Nothing is broken: a plug has worked loose. The walkthrough finds the port, spots the missing light and the plug that sticks out, and pushes it home.',
             'remember': ['No light with a lead plugged in usually means a loose plug.', 'Check the switch end before you blame the server.', 'Never unplug the neighbours while you look.']},
}
