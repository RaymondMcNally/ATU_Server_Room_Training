"""Where the controls sit on the blue lab panels, as fractions of the panel (0,0 = bottom left), read from the scan.
Shared by make_tex.py (printed panel) and devices.py (the 3D knobs, sockets and buttons on top of it)."""
A = {'size': (0.430, 0.128),
     'frames': [(0.10, 0.10, 0.47, 0.90), (0.47, 0.10, 0.63, 0.90), (0.64, 0.10, 0.88, 0.90)],
     'displays': [(0.13, 0.62, 0.30, 0.82), (0.49, 0.62, 0.61, 0.80)],
     'knobs': [(0.39, 0.70), (0.39, 0.34), (0.17, 0.34), (0.27, 0.34)],
     'sockets': [(x, 0.17 + 0.132 * i) for x in (0.68, 0.79) for i in range(6)],
     'switches': [(0.52, 0.32), (0.58, 0.32)], 'strip': None, 'buttons': []}
B = {'size': (0.430, 0.128),
     'frames': [(0.09, 0.16, 0.40, 0.90), (0.42, 0.10, 0.74, 0.90), (0.75, 0.10, 0.92, 0.90)],
     'displays': [(0.11, 0.66, 0.38, 0.84), (0.77, 0.62, 0.90, 0.80)],
     'knobs': [(0.15, 0.46), (0.24, 0.46), (0.33, 0.46)],
     'sockets': [(x, 0.20 + 0.19 * i) for x in (0.45, 0.60) for i in range(4)],
     'switches': [(0.14, 0.27), (0.20, 0.27), (0.26, 0.27), (0.32, 0.27)], 'strip': (0.10, 0.03, 0.34, 0.11),
     'buttons': [(0.79, 0.30, 'green'), (0.88, 0.30, 'red')]}
TOWER = {'size': (0.150, 0.192),
         'displays': [(0.18, 0.76, 0.86, 0.92)], 'terminals': [(0.60, 0.16 + 0.115 * i, 0.94, 0.245 + 0.115 * i) for i in range(4)],
         'knobs': [(0.18, 0.55), (0.40, 0.55)], 'sockets': [(x, y) for x in (0.14, 0.28, 0.42) for y in (0.18, 0.32)]}
