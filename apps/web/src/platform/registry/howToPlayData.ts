export interface GameHowToPlayGuide {
  gameId: string;
  related: [string, string];
  tagline: string;
  rules: [string, string, string];
  controls: string;
  proTip: string;
}

export const GAME_HOW_TO_PLAY: Record<string, GameHowToPlayGuide> = {
  "uno-no-mercy": {
    gameId: "uno-no-mercy",
    related: ["spin-wheel", "chain-reaction"],
    tagline:
      "Empty your hand first—or survive as the last player standing under the Mercy Rule (2–12 players).",
    rules: [
      "Match the active color, number, or symbol. Stack +2, +4, +6, and +10 penalties by playing an equal or higher draw card.",
      "Playing a 7 lets you swap hands with any player; playing a 0 passes every hand around the table in your chosen direction.",
      "Wild Color Roulette forces the next player to draw cards one by one until they pull the chosen color. Holding 25+ cards eliminates you!",
    ],
    controls:
      "Tap a highlighted card to play, tap the Draw Pile when needed, and hit the UNO button before rivals catch you.",
    proTip:
      "Hold onto a +6 or +10 as insurance—deflecting a massive stacked penalty onto the next seat often triggers an instant Mercy elimination.",
  },
  "chain-reaction": {
    gameId: "chain-reaction",
    related: ["dots-and-boxes", "wall-maze"],
    tagline:
      "Overload cells to trigger cascading explosions that convert every rival orb on the board.",
    rules: [
      "Place an orb on any empty cell or a cell you already control.",
      "Cells explode at critical mass: 2 orbs in corners, 3 on edges, and 4 in the interior—shooting 1 orb into each orthogonal neighbor.",
      "Exploding orbs convert adjacent enemy cells to your color and can chain-react until one player owns every orb.",
    ],
    controls:
      "Tap or click any empty or friendly grid square on your turn to drop an orb.",
    proTip:
      "Build pressure in corner and edge cells—they reach critical mass in just 1–2 turns and detonate deeply into opponent clusters.",
  },
  "wall-maze": {
    gameId: "wall-maze",
    related: ["checkers", "dots-and-boxes"],
    tagline:
      "Race your pawn to the opposite edge while dropping 2-tile walls to detour your rival.",
    rules: [
      "Each turn, either move your pawn 1 orthogonal square or place one of your 10 walls across 2 grid edges.",
      "When face-to-face with your rival's pawn, jump straight over them—or step diagonally if a wall or edge sits directly behind them.",
      "Walls cannot overlap, cross, or completely seal off either player's path to their goal edge.",
    ],
    controls:
      "Tap highlighted squares to move. Switch to Place Wall, tap/click intersections to preview, and tap again (or R / Right-Click) to rotate & confirm.",
    proTip:
      "Keep 2–3 walls in reserve for the endgame—one detour wall when your rival is two steps from victory can flip the entire race.",
  },
  "tic-tac-toe": {
    gameId: "tic-tac-toe",
    related: ["connect-four", "dots-and-boxes"],
    tagline:
      "Align three of your marks horizontally, vertically, or diagonally on a 3×3 grid.",
    rules: [
      "Players take turns placing Orange (X) and Blue (O) marks into empty squares.",
      "Form an unbroken line of three matching marks across any row, column, or diagonal to win immediately.",
      "If all nine squares fill with no three-in-a-row, the match ends in a draw.",
    ],
    controls: "Tap or click any empty square on the 3×3 board to place your mark.",
    proTip:
      "Claim the center square early or create a double-threat fork where two winning lines are open at once.",
  },
  "connect-four": {
    gameId: "connect-four",
    related: ["tic-tac-toe", "checkers"],
    tagline:
      "Drop colored discs into the 7×6 grid and connect four in any direction before your opponent.",
    rules: [
      "Players alternate dropping one disc into any non-full column; gravity pulls each disc to the lowest open slot.",
      "Connect four of your discs horizontally, vertically, or diagonally to win the round.",
      "If all 42 slots fill up without a four-in-a-row, the match ends in a draw.",
    ],
    controls:
      "Tap any column (or use Left/Right Arrow keys + Enter on desktop) to drop your disc.",
    proTip:
      "Control the center column—almost every winning horizontal and diagonal line passes through the middle.",
  },
  checkers: {
    gameId: "checkers",
    related: ["wall-maze", "connect-four"],
    tagline:
      "Jump rival pieces diagonally, chain multi-captures, and crown Kings to dominate the 8×8 board.",
    rules: [
      "Regular pieces move 1 square diagonally forward; jump diagonally over an adjacent rival piece into an empty square to capture it.",
      "Jumps are mandatory—if a capture can continue into another jump, you must chain the multi-jump in the same turn.",
      "Reaching the opponent's back row crowns your piece as a King, unlocking both forward and backward diagonal moves.",
    ],
    controls:
      "Tap a highlighted piece to select it, then tap any glowing destination dot to move or jump.",
    proTip:
      "Guard your back row early so your opponent cannot easily promote a King while you build central diagonal support.",
  },
  "dots-and-boxes": {
    gameId: "dots-and-boxes",
    related: ["chain-reaction", "tic-tac-toe"],
    tagline:
      "Claim edges between dots to close 1×1 boxes, earn bonus turns, and win the majority on a 5×5 grid.",
    rules: [
      "Take turns claiming a single horizontal or vertical edge between two adjacent dots.",
      "Drawing the 4th side of any square captures that box for 1 point and grants an immediate bonus turn.",
      "When all 25 boxes are claimed, the player with the most boxes wins.",
    ],
    controls:
      "Tap or click any dashed line segment between two dots to claim it.",
    proTip:
      "Avoid drawing the 3rd edge of a square—force your opponent to open long box chains that you can sweep on your next turn.",
  },
  "brick-blast": {
    gameId: "brick-blast",
    related: ["ping-pong", "dodge-arena"],
    tagline:
      "Deflect high-speed balls off your paddle, shatter brick formations, and push past your rival's goal line.",
    rules: [
      "Protect your side of the arena while bouncing balls to break bricks and score past your opponent's paddle.",
      "Two-hit armored bricks crack on first contact and shatter on the second strike.",
      "Catch falling power-ups like Multi-Ball, Wide Paddle, and Power Shot to overwhelm your rival's defense.",
    ],
    controls:
      "Drag anywhere in your half on touchscreens, or use Mouse / Left-Right Arrows / A & D on desktop.",
    proTip:
      "Strike the ball near the outer edges of your paddle to create sharp angled bank shots around central brick walls.",
  },
  "ping-pong": {
    gameId: "ping-pong",
    related: ["brick-blast", "mini-golf-duel"],
    tagline:
      "Fast-paced top-down table tennis duel with real Magnus spin curves and rapid rallies.",
    rules: [
      "Keep the ball in play and drive shots past your opponent's paddle to score a point.",
      "Moving laterally while striking imparts spin, bending the ball's trajectory across the table.",
      "First player to reach the winning target score claims the match.",
    ],
    controls:
      "Touch & drag horizontally in your half on mobile, or slide with Mouse / A & D / Arrow keys on desktop.",
    proTip:
      "Slice across the ball right at impact to send a sharp curving topspin return into your opponent's opposite corner.",
  },
  "knife-thrower": {
    gameId: "knife-thrower",
    related: ["light-fingers", "brick-blast"],
    tagline:
      "Time your throws from opposite sides into a spinning wooden trunk without striking embedded blades.",
    rules: [
      "Launch knives from your side into the shared rotating target trunk to score points.",
      "Hitting an already-embedded blade deflects your throw and hands an advantage to your rival.",
      "Outscore your opponent across sets to reach the winning score first.",
    ],
    controls:
      "Tap your half of the screen on mobile, or press Space / Click on desktop to throw.",
    proTip:
      "Watch the trunk's speed reversals and rhythm shifts before releasing—cluster knives tightly to choke off landing gaps for your rival.",
  },
  "star-catcher": {
    gameId: "star-catcher",
    related: ["dodge-arena", "mini-golf-duel"],
    tagline:
      "Pilot your starfighter across screen-wrapping space to capture 5 stars before your rival.",
    rules: [
      "Steer your drifting ship toward glowing golden stars—each captured star scores 1 point.",
      "Flying off any edge wraps your ship smoothly onto the opposite side of the arena.",
      "Avoid drifting asteroids and pulsing black holes that pull ships off course. First to 5 stars wins!",
    ],
    controls:
      "Touch & drag anywhere to steer on mobile, or use WASD / Arrow keys on desktop.",
    proTip:
      "Use screen-wrap shortcuts across the nearest border instead of turning all the way around when a star spawns behind you.",
  },
  "dodge-arena": {
    gameId: "dodge-arena",
    related: ["star-catcher", "knife-thrower"],
    tagline:
      "Survive escalating waves of falling strikes, sweeping lasers, and kinetic orbs longer than your rival.",
    rules: [
      "Both players enter the arena with 3 hearts as hazard waves ramp up in speed and intensity.",
      "Read warning indicators early—dashed rings mark meteor impacts and glowing lines telegraph laser sweeps.",
      "Every collision costs 1 heart; outlast your opponent or preserve more hearts to win!",
    ],
    controls:
      "Use the touch virtual joystick on mobile, or WASD / Arrow keys / Click & Hold Mouse on desktop.",
    proTip:
      "Stay near the inner quadrants during laser sweeps so you always have clean escape lanes in multiple directions.",
  },
  "mini-golf-duel": {
    gameId: "mini-golf-duel",
    related: ["ping-pong", "wall-maze"],
    tagline:
      "Sink your ball across 3 courses in the fewest total strokes using precision angles and bank shots.",
    rules: [
      "Players take turns putting across 3 distinct courses featuring timber rails, bumpers, sand, and water hazards.",
      "Landing in water resets your ball to its last safe spot with a +1 stroke penalty; max 8 strokes per hole.",
      "Lowest cumulative stroke total after all 3 holes wins the duel.",
    ],
    controls:
      "2-Step Control: Step 1 adjusts your aim angle (or drag on course), then tap Lock Aim; Step 2 drags the horizontal Power Bar and hits Shoot.",
    proTip:
      "Use the dashed rebound preview to bank safely off wooden rails rather than blasting full-power near water hazards.",
  },
  "typing-race": {
    gameId: "typing-race",
    related: ["light-fingers", "star-catcher"],
    tagline:
      "Sprint across 45 words on a dual-lane asphalt track—speed and zero-error precision win the checkered flag.",
    rules: [
      "Type the highlighted passage word by word from start to finish against a Ghost Bot or online rival.",
      "Uncorrected typos halt your car immediately until you backspace the mistake and match the text.",
      "First racer to reach 100% passage completion crosses the finish line to win!",
    ],
    controls:
      "Type on your physical or mobile keyboard; use Backspace (or Ctrl/Cmd+Backspace / Delete button) to clear mistakes.",
    proTip:
      "Prioritize clean accuracy over raw mashing—fixing two typos costs more speed than pacing steadily at 98%+ accuracy.",
  },
  "light-fingers": {
    gameId: "light-fingers",
    related: ["knife-thrower", "typing-race"],
    tagline:
      "Grab coins and banknotes into your safe vault in a simultaneous multi-touch reflex duel—first to 15 wins!",
    rules: [
      "Drag gold coins (+1 pt) and green banknotes (+3 pts) off the tabletop directly into your colored vault.",
      "If both players grab opposite ends of the same banknote, pull together—the note rips cleanly in half!",
      "First player to bank 15 points claims victory.",
    ],
    controls:
      "Touch & drag items simultaneously with multiple fingers on mobile, or click & drag with your mouse on desktop.",
    proTip:
      "Sweep loose +1 coins near your edge while contesting middle +3 banknotes—consistent coin banking wins tight races.",
  },
  "spin-wheel": {
    gameId: "spin-wheel",
    related: ["uno-no-mercy", "tic-tac-toe"],
    tagline:
      "Add participants, spin the weighted wheel, and pick one winner fairly every time.",
    rules: [
      "Enter names one by one into the participant list (minimum 1 entry, up to the wheel cap).",
      "Press Spin (or tap the wheel center) to launch a randomized, friction-driven spin.",
      "When the wheel stops, the top pointer highlights the chosen winner cleanly.",
    ],
    controls:
      "Type a name and press Enter or Add, then tap Spin Wheel to run the draw.",
    proTip:
      "Use Clear or Remove to run instant elimination rounds until a single finalist remains.",
  },
};

export function getGameHowToPlayGuide(
  gameId: string | null | undefined
): GameHowToPlayGuide | null {
  if (!gameId) return null;
  return GAME_HOW_TO_PLAY[gameId] ?? null;
}
