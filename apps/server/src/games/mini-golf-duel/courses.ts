// Shared by the browser and the authoritative simulation. Keep this module platform independent.
import type { CourseDef, MovingObstacleDef, SurfaceZone, WallSegment } from "./types.js";

export const COURSE_WIDTH = 380;
export const COURSE_HEIGHT = 600;
export const BALL_RADIUS = 7;
export const MAX_STROKES_PER_HOLE = 8;
export const TOTAL_HOLES = 9;

function rail(x: number, y: number, x2: number, y2: number, restitution = 0.75): WallSegment {
  return { p1: { x, y }, p2: { x: x2, y: y2 }, restitution };
}

function sweep(x: number, y: number, endX: number, endY: number, periodMs = 3200): MovingObstacleDef {
  const horizontal = x !== endX;
  return {
    id: "sweeper1", type: horizontal ? "horizontal" : "vertical",
    startX: x, startY: y, endX, endY, periodMs, speed: 1,
    width: horizontal ? 36 : 14, height: horizontal ? 14 : 36,
  };
}

interface Layout {
  cup: [number, number];
  tee?: [number, number];
  rails?: WallSegment[];
  pins?: [number, number, number, number?][];
  zones?: [SurfaceZone["type"], number, number, number, number][];
  gate?: MovingObstacleDef;
  capture?: [number, number];
}

function layout(name: string, par: number, spec: Layout): CourseDef {
  const [x, y] = spec.cup;
  const [teeX, teeY] = spec.tee ?? [190, 522];
  const [maxCaptureSpeed, lipOutSpeed] = spec.capture ?? [145, 230];
  return {
    id: name.toLowerCase().replaceAll(" ", "-"),
    name, par, width: COURSE_WIDTH, height: COURSE_HEIGHT,
    startPositions: { orange: { x: teeX - 40, y: teeY }, blue: { x: teeX + 40, y: teeY } },
    hole: { x, y, radius: 14, captureRadius: 13, maxCaptureSpeed, lipOutSpeed },
    walls: [
      rail(25, 25, 355, 25), rail(355, 25, 355, 575),
      rail(355, 575, 25, 575), rail(25, 575, 25, 25),
      ...spec.rails ?? [],
    ],
    bumpers: (spec.pins ?? []).map(([x, y, radius, restitution = 1.15], i) => ({
      id: "pin" + i, x, y, radius, restitution,
    })),
    surfaces: (spec.zones ?? []).map(([type, x, y, width, height], i) => ({
      id: type + i, type, x, y, width, height,
    })),
    movingObstacles: spec.gate ? [spec.gate] : [],
  };
}

// Tee and cup clearances allow a little lateral variation on every visit.
// Keep the first three IDs stable for games hosted by older servers.
export const COURSES: CourseDef[] = [
  layout("Garden Path", 3, {
    cup: [190, 90], tee: [190, 520],
    rails: [rail(100,310,280,310,.7), rail(280,310,280,330,.7), rail(280,330,100,330,.7),
      rail(100,330,100,310,.7), rail(25,440,70,410,.72), rail(355,440,310,410,.72)],
    pins: [[190,220,18]], zones: [["sand",270,130,75,110]],
  }),
  layout("Bumper Alley", 3, {
    cup: [190,75], tee: [190,530], capture: [140,225],
    rails: [rail(25,390,125,330,.78), rail(355,390,255,330,.78), rail(25,170,95,120,.8), rail(355,170,285,120,.8)],
    pins: [[110,230,21,1.2], [270,230,21,1.2], [190,290,23,1.25]],
    zones: [["sand",130,125,120,38]],
  }),
  layout("Water Challenge", 4, {
    cup: [190,80], tee: [190,540], capture: [140,220],
    rails: [rail(25,350,130,350,.7), rail(250,350,355,350,.7), rail(25,170,110,170,.7), rail(270,170,355,170,.7)],
    zones: [["water",25,175,105,170], ["water",250,175,105,170], ["sand",135,35,110,30]],
    gate: sweep(130,250,250,250),
  }),
  layout("Pine Bend", 3, {
    cup: [92,92], tee: [250,520],
    rails: [rail(25,350,167,350), rail(167,350,205,312), rail(355,210,270,135)],
    zones: [["rough",30,355,122,78], ["sand",95,176,74,58]], pins: [[240,238,16]],
  }),
  layout("Twin Falls", 4, {
    cup: [270,94], tee: [135,520],
    zones: [["water",25,322,205,69], ["water",152,174,203,64]],
    rails: [rail(25,405,104,405), rail(355,158,254,158)], pins: [[193,278,17]],
  }),
  layout("Sunset Bowl", 3, {
    cup: [190,120], rails: [rail(97,177,190,231), rail(190,231,283,177)],
    pins: [[95,364,22], [285,364,22]], zones: [["sand",140,300,100,65], ["rough",25,25,52,125]],
  }),
  layout("Island Hop", 3, {
    cup: [190,86], zones: [["water",112,202,156,130], ["sand",25,396,94,66]],
    pins: [[72,184,15], [306,330,15]], rails: [rail(25,112,90,47), rail(355,112,290,47)],
  }),
  layout("Slalom", 4, {
    cup: [130,88], tee: [244,520],
    rails: [rail(355,402,158,360), rail(25,230,213,201)],
    pins: [[90,322,17], [285,245,17]], zones: [["sand",270,80,85,65]],
  }),
  layout("Honeycomb", 3, {
    cup: [212,82], pins: [[111,185,21], [260,185,21], [190,255,23], [111,325,21], [260,325,21], [190,395,19]],
    zones: [["rough",25,200,38,140], ["rough",317,200,38,140]],
  }),
  layout("Dune Run", 3, {
    cup: [103,110], tee: [228,522],
    zones: [["sand",25,315,148,100], ["sand",208,160,147,82], ["sand",200,360,62,58]],
    rails: [rail(26,175,129,242), rail(355,310,284,350)],
  }),
  layout("Needle Eye", 4, {
    cup: [190,98], rails: [rail(25,352,149,270), rail(355,352,231,270)],
    pins: [[190,410,21]], zones: [["water",25,130,92,122], ["water",263,130,92,122]],
    gate: sweep(115,205,265,205,3900),
  }),
  layout("Lucky Seven", 3, {
    cup: [275,96], tee: [120,520],
    rails: [rail(25,160,228,160), rail(228,160,117,368)],
    zones: [["water",25,184,78,176], ["sand",245,310,110,66]], pins: [[275,233,20]],
  }),
  layout("River Fork", 4, {
    cup: [170,90], zones: [["water",25,165,115,145], ["water",240,165,115,145], ["water",140,360,100,70]],
    pins: [[98,350,16], [282,350,16]], rails: [rail(25,432,70,432), rail(355,432,310,432)],
  }),
  layout("The Compass", 3, {
    cup: [242,96], tee: [151,520],
    rails: [rail(190,188,190,255), rail(190,347,190,414), rail(74,301,146,301), rail(234,301,306,301)],
    pins: [[190,301,18]], zones: [["sand",25,95,88,90], ["rough",270,404,85,68]],
  }),
  layout("Sandy Cove", 3, {
    cup: [96,188], tee: [242,520],
    rails: [rail(25,247,171,247), rail(171,247,171,125), rail(355,280,286,342)],
    zones: [["sand",25,260,122,87], ["water",259,55,96,115]], pins: [[207,388,19]],
  }),
  layout("Picket Line", 4, {
    cup: [190,87], rails: [rail(84,200,84,388), rail(190,245,190,430), rail(296,200,296,388)],
    pins: [[137,291,16], [243,353,16]], zones: [["sand",128,149,125,42]],
    gate: sweep(120,209,260,209,4050),
  }),
  layout("Crosswind", 3, {
    cup: [102,92], tee: [267,522],
    zones: [["water",196,256,159,81], ["rough",25,118,38,174]],
    rails: [rail(25,365,110,281), rail(355,130,240,189)], gate: sweep(155,202,155,385,4300),
  }),
  layout("Rock Garden", 3, {
    cup: [260,87], tee: [135,518],
    pins: [[75,186,22], [185,216,27], [284,303,30], [134,375,24]],
    zones: [["sand",225,418,130,45], ["water",25,250,89,77]],
  }),
  layout("Alpine Pass", 4, {
    cup: [193,83], rails: [rail(25,410,125,310), rail(125,310,125,200), rail(355,410,255,310), rail(255,310,255,200)],
    zones: [["rough",28,196,86,112], ["rough",266,196,86,112]],
    gate: sweep(152,283,228,283,2700), pins: [[192,164,18]],
  }),
  layout("Switchback", 4, {
    cup: [85,85], tee: [129,530],
    rails: [rail(25,375,225,375), rail(225,375,225,291), rail(355,196,193,196)],
    zones: [["water",30,205,105,159], ["sand",268,230,87,47]],
    pins: [[179,288,16]],
  }),
  layout("Orchard Lane", 3, {
    cup: [204,105], rails: [rail(25,270,80,209), rail(355,270,300,209)],
    zones: [["rough",25,372,93,95], ["rough",262,372,93,95], ["sand",140,253,100,65]],
    pins: [[106,166,17], [274,166,17], [190,393,21]],
  }),
  layout("Breakwater", 3, {
    cup: [278,120], tee: [152,522],
    zones: [["water",25,276,154,112], ["water",236,222,119,56]],
    rails: [rail(176,25,176,146), rail(355,407,239,342)], pins: [[110,212,21]],
  }),
  layout("Bank Holiday", 3, {
    cup: [110,104], tee: [228,524],
    rails: [rail(25,420,120,325), rail(120,325,224,325), rail(355,248,280,173), rail(168,207,228,147)],
    zones: [["sand",269,376,86,80], ["rough",25,146,78,96]],
  }),
  layout("Lagoon Loop", 4, {
    cup: [190,278], tee: [204,527],
    rails: [rail(114,208,114,346), rail(114,346,266,346), rail(266,346,266,208)],
    zones: [["water",117,368,146,67], ["sand",121,53,134,62]],
    pins: [[76,157,19], [304,157,19]],
  }),
  layout("Copper Ridge", 3, {
    cup: [258,92], tee: [124,520],
    rails: [rail(25,302,111,218), rail(179,335,275,239), rail(275,239,355,239)],
    zones: [["rough",208,350,147,87], ["sand",25,85,89,71]], gate: sweep(158,145,285,145),
  }),
  layout("Pinball Pines", 4, {
    cup: [190,87], pins: [[72,224,17], [150,224,17], [230,224,17], [308,224,17], [190,323,26]],
    rails: [rail(25,364,103,413), rail(355,364,277,413)],
    zones: [["water",25,30,74,136], ["water",281,30,74,136]],
  }),
  layout("Kingfisher", 3, {
    cup: [115,99], tee: [251,520],
    zones: [["water",185,112,92,210], ["sand",75,382,100,52]],
    pins: [[87,276,24]], rails: [rail(355,380,253,380), rail(25,194,82,194)],
  }),
];

export interface CoursePick {
  id: string;
  mirror: boolean;
  teeOffset: number;
  cupOffset: number;
}

/** Draw once per round. A rematch has no holes in common with the last round. */
export function drawRound(previousIds: readonly string[] = []): CoursePick[] {
  const available = COURSES.filter(course => !previousIds.includes(course.id));
  if (available.length < TOTAL_HOLES) throw new Error("Not enough courses for a round");
  return Array.from({ length: TOTAL_HOLES }, () => {
    const index = Math.floor(Math.random() * available.length);
    const [course] = available.splice(index, 1);
    return {
      id: course.id, mirror: Math.random() < 0.5,
      teeOffset: Math.floor(Math.random() * 41) - 20,
      cupOffset: Math.floor(Math.random() * 33) - 16,
    };
  });
}

/** Rebuild the same course for either player without mutating the catalog. */
export function resolveCourse(pick: CoursePick): CourseDef {
  const course = COURSES.find(item => item.id === pick.id);
  if (!course) throw new Error("Unknown golf course " + pick.id);
  const flip = (x: number) => pick.mirror ? course.width - x : x;
  const point = (p: { x: number; y: number }) => ({ x: flip(p.x), y: p.y });
  const { orange, blue } = course.startPositions;
  return {
    ...course,
    hole: { ...course.hole, x: flip(course.hole.x) + pick.cupOffset },
    startPositions: {
      orange: { ...orange, x: flip(pick.mirror ? blue.x : orange.x) + pick.teeOffset },
      blue: { ...blue, x: flip(pick.mirror ? orange.x : blue.x) + pick.teeOffset },
    },
    walls: course.walls.map(w => ({ ...w, p1: point(w.p1), p2: point(w.p2) })),
    bumpers: course.bumpers.map(b => ({ ...b, ...point(b) })),
    surfaces: course.surfaces.map(s => ({ ...s, x: pick.mirror ? flip(s.x + s.width) : s.x })),
    movingObstacles: course.movingObstacles.map(o => ({ ...o, startX: flip(o.startX), endX: flip(o.endX) })),
  };
}
