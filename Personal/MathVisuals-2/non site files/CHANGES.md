# What changed in MathVisuals-2

Built 2026-12-22 from the plan in `MathVisuals-audit/03-Plan.md`. Your old folder, `MathVisuals`, was not touched.
Nothing has been uploaded, and nothing has been tried in a classroom yet.

## Every tool

- **Two sizes of type.** Math the class reads is about 50 and 33 pixels tall on a 1366 × 768 screen (70 and 47 at 1080p).
  On a picture 2 feet tall, that reads to about 30 and 20 feet. Buttons and hints stay smaller, for you at the board.
- **One screen.** The setup, the picture and the answer fit without scrolling on a laptop and at projector size.
- **The same buttons in the same corner:** How it works, Undo, Start over. "Submit" is gone; each button says what it does.
- **You reveal the answer.** The class sees "?" first in Fraction Visualizer, Graphs in Real Life, Probability and Bell Curve.
- **The move stays visible.** Before is dashed, after is solid, with an arrow or a rise and run between them.
- **Math written one way:** a true minus sign, stacked fractions, parentheses only around negatives, ≈ for anything rounded.
  Red only means wrong or negative.
- Every button is at least 44 pixels, works from the keyboard, and has been checked in light and dark.

## Tool by tool

| Tool | New | Taken out |
| --- | --- | --- |
| **Homepage** | New headline, three quick links, real pictures of the tools, 490 words instead of 1,116 | "Made to be read from the back row" and the other claims the audit couldn't confirm |
| **Integer Number Line** | Add and Subtract buttons, a dashed start and an arrow with the size of the move, Undo | The subtitle and footnote (now in the notes) |
| **Fraction Visualizer** | Both jobs on one screen. Shade, then count, then simplify, one press each. A negative first fraction gets a message instead of a wrong picture | |
| **PEMDAS Balance** | You choose the operation, by mouse or keyboard. A wrong order tips the scale and shows both values. 2 ÷ 3 is ≈ 0.67. "Wait for my click" pace | |
| **Equation Balance** | Your lines of work sit beside the scale. x² = 49 says that −7 works too | |
| **Polynomial Playground** | "Wait for my click": "3 · x = ?" stays until you press | |
| **Graphing Explorer** | Larger plane, rise and run drawn on the line, table starts near 0 and holds still while you drag | The magnifier for the plane (the plane is now the large picture) |
| **Graphs in Real Life** | The best-fit equation sits beside its line. The rate of change asks first, then answers. It asks before clearing points | |
| **Linear Functions** | Published. Example buttons on the first screen. "2y = 4x + 2" gets a message instead of a wrong line | "Stacked / Side by side" switch, floating and movable windows |
| **Exponential Growth** | Published. Table and graph agree to the cent. Carbon-14 moves in steps of 5,730 years | The same two as Linear Functions |
| **Probability Manipulator** | "Heads or Red = ?" first, then the answer, then the rule. "Two separate experiments" is on the board from the start. Says that 20 is the largest denominator | The pop-up window (the work is now beside the grid), the color pickers |
| **Bell Curve Simulator** | ±1, 2 and 3 SD always give 68.27, 95.45 and 99.73%. One layer per press | Extra cards and labels around the graph |
| **Shape Transformations** | Arrows and the mirror line stay after a move. Type corners into a box to draw a shape. Undo covers drags | Measurements of every shape at once (now one shape and its image), the × 2 window, the pop-up form over the plane |
| **Line Constructions** | "60°" sits inside its angle and the full name is in the list. Sticks of 3, 4 and 5 close into a triangle. Click a line to change it | The color choice while making a line (change it afterwards), the right-click menu, the "Clear all" question (Undo brings it back) |

### A bug found at the very end

In Line Constructions, sliding one stick onto another **of the same length** made one of them disappear, so you couldn't
build an equilateral or isosceles triangle that way. The old version does this too. Now they join at one end and the loose
stick swings aside. Three sticks of 6 close into a triangle with exactly 60° at each corner.

## Where I didn't follow the plan exactly

- **Equation Balance** says "The left side is now 4 less" when it tips, not the value of both pans. The values would give x away.
- **PEMDAS Balance on phones:** the operation signs on the pan are 26 × 31 pixels, under the 44 target, because the expression
  has to fit. Step and Go are full size and do the same job.
- **Colored math labels** (the orange +2.25, the green +11) have a contrast between 4.5 and 7 to 1. The plan aimed for 7. All text is above 4.5.
- **Line Constructions:** in a small triangle an angle's number can sit outside its angle, tied to it by a dotted line, when it doesn't fit inside.

## Added on 2026-12-23: Trig Ratio Explorer

A new Geometry tool: in a right triangle, if the angles stay the same, do the side ratios have to stay the same?

- **Size** keeps all three angles locked. AB can be typed, stepped (− +), halved, doubled or dragged.
  One square is always 1. **Auto zoom** is off to begin with; turned on, the drawing zooms until the triangle fits and says what one square is worth.
  The page stops at 0.001 and 1,000,000 because longer numbers don't fit.
- **Angle** has a lock on the hypotenuse, in the panel and on the drawing. Unlocked, B can be dragged anywhere, and the slider keeps AC the same.
- The whole triangle can be dragged, or moved with the arrow keys.
- **Freeze** keeps up to five triangles as dashed outlines and in a table. Nothing on the drawing is dashed or dotted before that.
  An outline stays where it was frozen.
- **Show sin, cos, tan** starts on and keeps your choice until the page closes.
- When a side is too short for its label, the label sits nearby on a thin line, always on the outside of its own side.
- It is listed on the homepage, in every page's footer, in the site map, and under "Related tools" in Shape Transformations and Line Constructions.
  Its test is `tests/trig.js`; it checks about 2,700 settings on each of four screen sizes for labels that cover each other.
- The first version also had guided steps and a Shape mode with a second triangle. Both were taken out the same day, to keep this a simple right triangle tool.

## For the site itself

- `README.md` and `TODO.md` are out of the upload folder, and `.htaccess` blocks any `.md` or `.csv` file.
- Links to styles and scripts now end in a version code, so teachers get a new version right away instead of up to a month later.
- New pictures for the homepage and for shared links. The site map dates are today's.
- The offline copy of Real-Life Graphs is now called **Graphs in Real Life**, like the tool.

## What was tested, and what wasn't

Tested in Chromium: every link on all 19 pages, the math table in the plan, laptop, 1080p, tablet, phone and 200% zoom, light and dark,
keyboard, contrast, the 14 offline copies with the network off, and the server settings on a real Apache.
The suggestion form was only tested empty. Nothing was sent.

Not tested: Safari, Firefox, a real iPad or Chromebook, a real projector, a real whiteboard, or students.
