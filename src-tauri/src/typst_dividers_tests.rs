// The dividers pass test, native half. dividersGate.test.ts writes one Single .typ per divider form, width and
// alignment; each is compiled as stock typst compiles it and the shapes on its page are read back.

use typst::layout::{Frame, FrameItem, Point};
use typst::visualize::{Geometry, Paint, Shape};
use typst_layout::PagedDocument;

use crate::typst_gate_support::{compiled, gate_folder};

/// One shape on the page: its box in points, its fill and its stroke.
struct Drawn {
  left: f64,
  top: f64,
  width: f64,
  is_line: bool,
  fill: String,
  stroke: String,
  thickness: f64,
  dash: Vec<f64>,
}

fn hex(paint: &Paint) -> String {
  match paint {
    Paint::Solid(color) => color.to_hex().to_string(),
    _ => String::new(),
  }
}

fn drawn(shape: &Shape, at: Point) -> Drawn {
  let bounds = shape.geometry.bbox(None);
  Drawn {
    left: (at.x + bounds.min.x).to_pt(),
    top: (at.y + bounds.min.y).to_pt(),
    width: (bounds.max.x - bounds.min.x).to_pt(),
    is_line: matches!(shape.geometry, Geometry::Line(_)),
    fill: shape.fill.as_ref().map(hex).unwrap_or_default(),
    stroke: shape.stroke.as_ref().map(|stroke| hex(&stroke.paint)).unwrap_or_default(),
    thickness: shape.stroke.as_ref().map(|stroke| stroke.thickness.to_pt()).unwrap_or_default(),
    dash: shape.stroke.as_ref().and_then(|stroke| stroke.dash.as_ref()).map(|dash| dash.array.iter().map(|length| length.to_pt()).collect()).unwrap_or_default(),
  }
}

/// The shapes of the divider `name`, left to right.
fn shapes(name: &str) -> Vec<Drawn> {
  fn walk(frame: &Frame, origin: Point, out: &mut Vec<Drawn>) {
    for (position, item) in frame.items() {
      let at = origin + *position;
      match item {
        FrameItem::Group(group) => walk(&group.frame, at, out),
        // The page's own fill is the one rectangle.
        FrameItem::Shape(shape, _) if !matches!(shape.geometry, Geometry::Rect(_)) => out.push(drawn(shape, at)),
        _ => {}
      }
    }
  }
  let document: PagedDocument = compiled(&gate_folder("dividers"), &format!("{name}.typ"), &[]);
  let mut out = Vec::new();
  walk(&document.pages()[0].frame, Point::zero(), &mut out);
  out.sort_by(|first, second| first.left.total_cmp(&second.left).then(first.top.total_cmp(&second.top)));
  out
}

fn close(first: f64, second: f64) -> bool {
  (first - second).abs() < 0.05
}

/// The column the dividers sit in: its left edge and width, read from a full width rule.
fn column() -> (f64, f64) {
  let rule = &shapes("untouched")[0];
  (rule.left, rule.width)
}

#[test]
fn a_line_prints_its_weight_color_and_dash() {
  for (name, color, weight, dash) in [
    ("untouched", "#e5e7eb", 0.5, vec![]),
    ("new", "#9ca3af", 0.5, vec![]),
    ("line", "#b3261e", 1.0, vec![]),
    ("dashed", "#6b7280", 0.8, vec![5.0, 3.0]),
    ("dotted", "#6b7280", 1.6, vec![0.0, 4.0]),
  ] {
    let found = shapes(name);
    assert_eq!(found.len(), 1, "{name}");
    let rule = &found[0];
    assert!(rule.is_line && rule.stroke == color && close(rule.thickness, weight), "{name}: {} {}", rule.stroke, rule.thickness);
    assert_eq!(rule.dash, dash, "{name}");
  }
}

#[test]
fn a_double_is_two_rules_two_points_and_a_weight_apart() {
  let rules = shapes("double");
  assert_eq!(rules.len(), 2);
  assert!(rules.iter().all(|rule| rule.is_line && rule.stroke == "#374151" && close(rule.thickness, 0.6)));
  assert!(close((rules[1].top - rules[0].top).abs(), 2.6), "{}", rules[1].top - rules[0].top);
}

#[test]
fn each_ornament_is_drawn_in_its_color() {
  let (left, width) = column();
  for name in ["dots", "stars"] {
    let marks = shapes(name);
    assert_eq!(marks.len(), 3, "{name}");
    assert!(marks.iter().all(|mark| !mark.is_line && mark.fill == "#b3261e" && mark.stroke.is_empty()), "{name}");
    let middle = |mark: &Drawn| mark.left + mark.width / 2.0;
    assert!(close(middle(&marks[1]), left + width / 2.0) && close(middle(&marks[2]) - middle(&marks[0]), 30.0), "{name} is centered");
  }
  let parts = shapes("diamond");
  assert_eq!(parts.len(), 3);
  let diamond = parts.iter().find(|part| !part.is_line).expect("the diamond prints");
  assert!(close(diamond.width, 8.4) && diamond.fill == "#b3261e");
  for rule in parts.iter().filter(|part| part.is_line) {
    assert!(close(rule.width, width * 0.3 - 8.4) && close(rule.thickness, 0.8), "{}", rule.width);
  }
}

#[test]
fn width_and_alignment_apply() {
  let (left, width) = column();
  for (name, start) in [("line", 0.35), ("line-left", 0.0), ("line-right", 0.7)] {
    let rule = &shapes(name)[0];
    assert!(close(rule.width, width * 0.3) && close(rule.left, left + width * start), "{name}: {} {}", rule.left, rule.width);
  }
  let diamond_line = &shapes("diamond")[0];
  assert!(close(diamond_line.left, left + width * 0.2), "{}", diamond_line.left);
  assert!(close(shapes("dots-left")[0].left, left + 3.3));
  let last = &shapes("dots-right")[2];
  assert!(close(last.left + last.width, left + width - 3.3), "{}", last.left + last.width);
}
