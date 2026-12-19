import { bib, box, CREAM, ellipse, eyes, foot, hand, INK, mouth, shoe, SUN, TOMATO, type Ctx, type Pen, type Pose } from "./rig";

// The six runners. All face right, stand on y = 0 and are roughly 110 units
// tall, so the stage can treat them the same.

type Art = (p: Pen, pose: Pose) => void;

export interface Body {
  draw: Art;
  /** Top of the head, for hats, crowns and things landing on it. */
  top: [x: number, y: number];
  /** Where food goes in. */
  mouth: [x: number, y: number];
  /** Face only, for the progress strip and the podium. */
  face: { x: number; y: number; zoom: number };
}

const run = (pose: Pose, amount: number) => -Math.abs(Math.sin(pose.phase)) * amount * Math.min(1, pose.stride);

const moose: Art = (p, pose) => {
  const fur = "#C9702B";
  const dark = "#8F4A1C";
  const pale = "#F0BC82";
  const y = run(pose, 6);
  const back = foot(pose, 1, 23, 22);
  const front = foot(pose, 0, 23, 22);
  const arm1 = hand(pose, 1, 32);
  p.hose(-4, -74 + y, -4 + arm1.x, -74 + y + arm1.y, arm1.bend, 10, dark);
  p.hose(-9, -40 + y, back.x - 6, back.y - 6, -7, 11, dark);
  hoof(p, back.x - 6, back.y, back.angle);
  // Scarf tail first, so it streams out from behind the neck.
  const flap = Math.sin(pose.t * 11) * 7;
  p.blob((c) => {
    c.moveTo(4, -97 + y);
    c.quadraticCurveTo(-22, -104 + y + flap, -42, -90 + y - flap);
    c.lineTo(-38, -77 + y - flap);
    c.quadraticCurveTo(-20, -88 + y + flap, 6, -83 + y);
    c.closePath();
  }, TOMATO);
  p.blob((c) => {
    c.moveTo(-24, -42 + y);
    c.bezierCurveTo(-42, -78 + y, -16, -106 + y, 10, -100 + y);
    c.bezierCurveTo(34, -94 + y, 34, -44 + y, 14, -34 + y);
    c.bezierCurveTo(2, -28 + y, -18, -30 + y, -24, -42 + y);
  }, fur);
  p.mark((c) => {
    c.fillStyle = pale;
    c.beginPath();
    c.ellipse(13, -58 + y, 13, 20, -0.1, 0, Math.PI * 2);
    c.fill();
  });
  p.hose(7, -40 + y, front.x + 4, front.y - 6, -7, 11, fur);
  hoof(p, front.x + 4, front.y, front.angle);
  bib(p, -8, -62 + y, -0.08, 1);
  antler(p, 40, -127 + y, 1, 0.3);
  p.blob(ellipse(12, -121 + y, 9, 5, 0.5), dark);
  p.blob((c) => {
    c.moveTo(4, -92 + y);
    c.bezierCurveTo(2, -122 + y, 16, -134 + y, 32, -132 + y);
    c.bezierCurveTo(46, -130 + y, 44, -118 + y, 54, -115 + y);
    c.bezierCurveTo(78, -110 + y, 76, -84 + y, 56, -84 + y);
    c.bezierCurveTo(44, -84 + y, 40, -90 + y, 30, -88 + y);
    c.closePath();
  }, fur);
  p.mark((c) => {
    c.fillStyle = pale;
    c.beginPath();
    c.moveTo(48, -114 + y);
    c.bezierCurveTo(74, -112 + y, 72, -87 + y, 56, -87 + y);
    c.bezierCurveTo(43, -88 + y, 40, -108 + y, 48, -114 + y);
    c.fill();
    c.fillStyle = INK;
    c.beginPath();
    c.ellipse(61, -106 + y, 3.4, 2.3, 0.6, 0, Math.PI * 2);
    c.ellipse(53, -108 + y, 2.6, 1.9, 0.4, 0, Math.PI * 2);
    c.fill();
  });
  mouth(p, pose, 55, -95 + y, 13);
  antler(p, 16, -129 + y, -1, -0.2);
  eyes(p, pose, [[24, -120 + y, 8.5], [38, -121 + y, 8.5]], 0, fur);
  p.blob((c) => {
    c.moveTo(0, -98 + y);
    c.quadraticCurveTo(16, -84 + y, 37, -90 + y);
    c.lineTo(35, -79 + y);
    c.quadraticCurveTo(14, -73 + y, -3, -86 + y);
    c.closePath();
  }, TOMATO);
  const arm0 = hand(pose, 0, 32);
  p.hose(-2, -74 + y, -2 + arm0.x, -74 + y + arm0.y, arm0.bend, 10, fur);
};

function hoof(p: Pen, x: number, y: number, angle: number): void {
  p.at(x, y, angle, () => p.blob((c) => {
    c.moveTo(-7, -10);
    c.lineTo(6, -10);
    c.lineTo(12, 1);
    c.lineTo(-9, 1);
    c.closePath();
  }, "#3D2412", 0));
}

function antler(p: Pen, x: number, y: number, way: 1 | -1, turn: number): void {
  p.at(x, y, turn, () => p.blob((c) => {
    c.moveTo(-4, 2);
    c.quadraticCurveTo(-2, -10, 4, -13);
    c.quadraticCurveTo(0, -24, 5, -31);
    c.quadraticCurveTo(10, -30, 10, -20);
    c.quadraticCurveTo(14, -31, 20, -34);
    c.quadraticCurveTo(25, -30, 20, -19);
    c.quadraticCurveTo(28, -26, 33, -25);
    c.quadraticCurveTo(36, -18, 26, -11);
    c.quadraticCurveTo(35, -12, 37, -8);
    c.quadraticCurveTo(30, 4, 14, -1);
    c.quadraticCurveTo(7, 0, 5, 5);
    c.closePath();
  }, "#FFDCA0"), way, 1);
}

const grandma: Art = (p, pose) => {
  const cardigan = "#B06BE0";
  const skin = "#FFCFA6";
  const shake = pose.stride > 0.06 && !pose.air ? Math.sin(pose.phase * 3) * 1.4 : 0;
  const y = shake;
  const wheel = (x: number, r: number) => {
    p.blob(ellipse(x, -r, r), "#3A3152", 0);
    p.mark((c) => {
      c.translate(x, -r);
      c.rotate(pose.phase * 1.4);
      c.fillStyle = CREAM;
      c.beginPath();
      c.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 2.6;
      c.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        c.moveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
        c.lineTo(-Math.cos(a) * r * 0.55, -Math.sin(a) * r * 0.55);
      }
      c.stroke();
    });
  };
  // Flag on a bendy pole.
  const sway = Math.sin(pose.t * 8) * 3 - Math.min(pose.stride, 1.4) * 7;
  const fx = -42 + sway;
  p.hose(-36, -36 + y, fx, -104 + y, 3, 2.5, CREAM);
  p.blob((c) => {
    c.moveTo(fx, -105 + y);
    c.quadraticCurveTo(fx - 14, -112 + y + sway * 0.4, fx - 27, -101 + y);
    c.lineTo(fx - 26, -85 + y);
    c.quadraticCurveTo(fx - 13, -95 + y + sway * 0.4, fx, -88 + y);
    c.closePath();
  }, SUN, 0);
  p.mark((c) => {
    c.fillStyle = INK;
    c.font = '13px "Dela Gothic One"';
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(String(p.number ?? 2), fx - 13, -97 + y);
  });
  wheel(-27, 14);
  // Seat back, then the rider, then the body of the scooter.
  p.blob(box(-41, -67 + y, 13, 36, 6), "#4A3E6B");
  p.hose(-8, -38 + y, 12, -22 + y, -8, 12, "#6B4FA0");
  shoe(p, { x: 15, y: -17 + y, angle: -0.1 }, "#FFF8EA", 0.85);
  p.blob((c) => {
    c.moveTo(-27, -34 + y);
    c.bezierCurveTo(-36, -66 + y, -20, -82 + y, -4, -80 + y);
    c.bezierCurveTo(12, -78 + y, 14, -52 + y, 8, -34 + y);
    c.closePath();
  }, cardigan);
  p.mark((c) => {
    c.fillStyle = "#FFF8EA";
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(4 + (i === 1 ? 1.5 : 0), -68 + y + i * 11, 2.3, 0, Math.PI * 2);
      c.fill();
    }
  });
  p.blob((c) => {
    c.moveTo(-46, -24 + y);
    c.quadraticCurveTo(-46, -40 + y, -30, -40 + y);
    c.lineTo(-3, -40 + y);
    c.quadraticCurveTo(4, -40 + y, 6, -30 + y);
    c.quadraticCurveTo(9, -17 + y, 20, -17 + y);
    c.lineTo(44, -18 + y);
    c.quadraticCurveTo(50, -10 + y, 42, -8 + y);
    c.lineTo(-36, -8 + y);
    c.quadraticCurveTo(-46, -10 + y, -46, -24 + y);
  }, TOMATO);
  p.mark((c) => {
    c.strokeStyle = SUN;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-40, -26 + y);
    c.lineTo(-3, -26 + y);
    c.stroke();
  });
  wheel(38, 13);
  p.hose(40, -20 + y, 29, -62 + y, 0, 6, "#4A3E6B");
  p.hose(29, -62 + y, 19, -66 + y, 0, 4.5, "#4A3E6B");
  p.blob((c) => {
    c.moveTo(34, -54 + y);
    c.lineTo(58, -54 + y);
    c.lineTo(54, -36 + y);
    c.lineTo(38, -36 + y);
    c.closePath();
  }, "#E9B36B");
  p.mark((c) => {
    c.strokeStyle = "#A8733A";
    c.lineWidth = 1.8;
    c.beginPath();
    for (let i = 1; i < 4; i++) {
      c.moveTo(34 + i * 6, -53 + y);
      c.lineTo(36.5 + i * 4.6, -37 + y);
    }
    c.moveTo(36, -45 + y);
    c.lineTo(56, -45 + y);
    c.stroke();
  });
  const bob = pose.stride > 0.06 ? Math.sin(pose.phase * 2) * 1.5 : Math.sin(pose.t * 2.2);
  const hy = y + bob;
  p.blob(ellipse(-23, -110 + hy, 10), "#E7E2F0");
  p.blob(ellipse(-4, -98 + hy, 20, 21), "#E7E2F0");
  p.blob((c) => {
    c.moveTo(-9, -106 + hy);
    c.bezierCurveTo(4, -115 + hy, 18, -108 + hy, 18, -95 + hy);
    c.bezierCurveTo(18, -80 + hy, 4, -76 + hy, -6, -80 + hy);
    c.bezierCurveTo(-14, -84 + hy, -14, -100 + hy, -9, -106 + hy);
  }, skin);
  p.mark((c) => {
    c.fillStyle = "rgba(255,75,43,.35)";
    c.beginPath();
    c.arc(-3, -88 + hy, 4.5, 0, Math.PI * 2);
    c.fill();
  });
  eyes(p, pose, [[1, -97 + hy, 6.5], [13, -97 + hy, 6.5]], 0.8, skin);
  p.mark((c) => {
    c.strokeStyle = INK;
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(1, -97 + hy, 8.6, 0, Math.PI * 2);
    c.moveTo(21, -97 + hy);
    c.arc(13, -97 + hy, 8.2, 0, Math.PI * 2);
    c.moveTo(-7.5, -98 + hy);
    c.lineTo(-15, -100 + hy);
    c.stroke();
  });
  mouth(p, pose, 9, -84 + hy, 9);
  if (pose.arms === "run" || pose.arms === "down" || pose.arms === "forward") p.hose(-7, -68 + y, 20, -66 + y, 7, 9, "#9A55CC");
  else {
    // Raised arms go wide, or they would cover her face.
    const wide = pose.arms === "up" ? 27 : 0;
    const a = hand(pose, 0, 30);
    p.hose(-7, -68 + y, -7 + a.x - wide, -68 + y + a.y, a.bend, 9, "#9A55CC");
    const b = hand(pose, 1, 30);
    p.hose(0, -68 + y, b.x + wide, -68 + y + b.y, b.bend, 9, cardigan);
  }
};

const toast: Art = (p, pose) => {
  const y = run(pose, 8) - 4;
  const back = foot(pose, 1, 22, 24);
  const front = foot(pose, 0, 22, 24);
  const wobble = Math.sin(pose.phase * 2) * 0.05 * Math.min(1, pose.stride);
  const limb = "#8A4B16";
  const arm1 = hand(pose, 1, 30);
  p.hose(12, -60 + y, 12 + arm1.x, -60 + y + arm1.y, arm1.bend, 6, limb);
  p.hose(-9, -32 + y, back.x - 7, back.y - 7, -8, 6.5, limb);
  shoe(p, { ...back, x: back.x - 7 }, "#FFF8EA");
  p.at(0, -66 + y, wobble, () => {
    const slice = (grow: number) => (c: Ctx) => {
      const w = 35 + grow;
      const b = 36 + grow;
      c.moveTo(-w + 4, b - 6);
      c.lineTo(-w + 4, -6);
      c.bezierCurveTo(-w - 10, -12, -w - 6, -b - 2, -w + 12, -b - 2);
      c.bezierCurveTo(-12, -b - 9, 12, -b - 9, w - 12, -b - 2);
      c.bezierCurveTo(w + 6, -b - 2, w + 10, -12, w - 4, -6);
      c.lineTo(w - 4, b - 6);
      c.quadraticCurveTo(w - 4, b, w - 10, b);
      c.lineTo(-w + 10, b);
      c.quadraticCurveTo(-w + 4, b, -w + 4, b - 6);
    };
    // A thick slice: the crust shows behind the face.
    p.at(-7, 2, 0, () => p.blob(slice(0), "#A85B1B", 0));
    p.blob(slice(0), "#C97A2B", 0);
    p.mark((c) => {
      c.beginPath();
      slice(-6)(c);
      c.fillStyle = "#FFD489";
      c.fill();
      c.fillStyle = "rgba(201,122,43,.35)";
      for (const [x, yy, r] of [[-18, 18, 3], [17, 22, 4], [22, -8, 2.5], [-22, -2, 2], [4, 28, 2.5], [-8, -30, 2.5]] as const) {
        c.beginPath();
        c.arc(x, yy, r, 0, Math.PI * 2);
        c.fill();
      }
    });
    const slide = Math.sin(pose.t * 3) * 2;
    p.at(-5 + slide, -39, -0.12 + slide * 0.02, () => {
      p.blob((c) => {
        c.moveTo(-15, -9);
        c.lineTo(11, -10);
        c.quadraticCurveTo(17, -9, 16, -2);
        c.quadraticCurveTo(17, 10, 12, 11);
        c.quadraticCurveTo(8, 12, 8, 4);
        c.lineTo(-4, 4);
        c.quadraticCurveTo(-5, 17, -10, 15);
        c.quadraticCurveTo(-13, 12, -12, 4);
        c.quadraticCurveTo(-19, 3, -15, -9);
      }, "#FFF07A");
    });
    eyes(p, pose, [[0, -6, 9.5], [18, -6, 9.5]], 1.4, "#FFD489");
    mouth(p, pose, 10, 12, 15);
    bib(p, -17, 20, -0.06, 3, 0.8);
  });
  p.hose(7, -32 + y, front.x + 5, front.y - 7, -8, 6.5, limb);
  shoe(p, { ...front, x: front.x + 5 }, "#FFF8EA");
  const arm0 = hand(pose, 0, 30);
  p.hose(-26, -58 + y, -26 + arm0.x, -58 + y + arm0.y, arm0.bend, 6, limb);
};

const pigeon: Art = (p, pose) => {
  const grey = "#7F9BD1";
  const dark = "#4E689F";
  const y = run(pose, 4);
  const back = foot(pose, 1, 17, 18);
  const front = foot(pose, 0, 17, 18);
  const leg = (x: number, hip: number, f: { x: number; y: number; angle: number }) => {
    p.hose(hip, -32 + y, x + f.x, f.y - 2, -6, 3.6, "#FF8A5C");
    p.at(x + f.x, f.y, f.angle, () => {
      for (const a of [-0.1, 0.22]) p.hose(-5, -1, 12 * Math.cos(a), -1 + 10 * Math.sin(a) * 0.4, 0, 3.4, "#FF8A5C");
    });
  };
  leg(-5, -5, back);
  p.blob((c) => {
    c.moveTo(-24, -52 + y);
    c.lineTo(-60, -50 + y);
    c.lineTo(-62, -40 + y);
    c.lineTo(-55, -35 + y);
    c.lineTo(-22, -34 + y);
    c.closePath();
  }, dark);
  // The head pumps like a real pigeon's: it stays behind, then snaps forward.
  const beat = Math.sin(pose.phase * 2);
  const pump = pose.stride > 0.06 && !pose.air ? Math.sign(beat) * Math.min(1, Math.abs(beat) * 2.4) * 6 : Math.sin(pose.t * 3) * 1.5;
  const hx = 24 + pump;
  const hy = -88 + y - Math.abs(pump) * 0.3;
  p.blob((c) => {
    c.moveTo(-36, -44 + y);
    c.bezierCurveTo(-30, -66 + y, 0, -72 + y, 10, -74 + y);
    c.quadraticCurveTo(hx - 14, hy + 6, hx - 10, hy);
    c.lineTo(hx + 12, hy + 4);
    c.quadraticCurveTo(hx + 12, hy + 16, 34, -60 + y);
    c.bezierCurveTo(44, -38 + y, 24, -20 + y, 0, -22 + y);
    c.bezierCurveTo(-18, -22 + y, -32, -30 + y, -36, -44 + y);
  }, grey);
  p.mark((c) => {
    // Neck shimmer.
    c.beginPath();
    c.moveTo(10, -72 + y);
    c.quadraticCurveTo(hx - 12, hy + 12, hx - 10, hy + 6);
    c.lineTo(hx + 12, hy + 8);
    c.quadraticCurveTo(hx + 10, hy + 20, 33, -62 + y);
    c.closePath();
    c.fillStyle = "#3FC59A";
    c.fill();
    c.beginPath();
    c.moveTo(13, -67 + y);
    c.quadraticCurveTo(24, -56 + y, 36, -60 + y);
    c.lineTo(38, -50 + y);
    c.quadraticCurveTo(22, -46 + y, 6, -58 + y);
    c.closePath();
    c.fillStyle = "#A96BE0";
    c.fill();
  });
  leg(5, 6, front);
  p.blob(ellipse(hx, hy, 17, 16), grey);
  p.blob((c) => {
    c.moveTo(hx + 13, hy - 4);
    c.quadraticCurveTo(hx + 30, hy - 2, hx + 32, hy + 6);
    c.quadraticCurveTo(hx + 22, hy + 8, hx + 13, hy + 8);
    c.closePath();
  }, SUN, 0);
  if (pose.mouth === "open" || pose.mouth === "yell" || pose.mouth === "sing") {
    p.blob((c) => {
      c.moveTo(hx + 11, hy + 7);
      c.quadraticCurveTo(hx + 22, hy + 10, hx + 25, hy + 17);
      c.quadraticCurveTo(hx + 14, hy + 17, hx + 9, hy + 12);
      c.closePath();
    }, "#F0A020", 0);
  }
  p.blob(ellipse(hx + 14, hy - 4, 5, 3.4), "#FFF8EA", 0);
  eyes(p, pose, [[hx - 3, hy - 4, 7.5], [hx + 8, hy - 6, 7]], 2.1, grey);
  p.blob((c) => {
    c.moveTo(hx - 17, hy - 6);
    c.quadraticCurveTo(hx - 4, hy - 20, hx + 13, hy - 12);
    c.lineTo(hx + 11, hy - 18);
    c.quadraticCurveTo(hx - 4, hy - 27, hx - 18, hy - 12);
    c.closePath();
  }, TOMATO, 0);
  const flap = pose.arms === "up" || pose.arms === "flail" || pose.air ? Math.sin(pose.t * 26) * 1.1 - 0.9 : pose.arms === "run" ? Math.sin(pose.phase * 2) * 0.14 * pose.stride : 0;
  p.at(4, -55 + y, flap, () => {
    p.blob((c) => {
      c.moveTo(4, -6);
      c.bezierCurveTo(-6, -16, -38, -8, -50, 8);
      c.quadraticCurveTo(-40, 10, -38, 12);
      c.quadraticCurveTo(-28, 14, -26, 17);
      c.bezierCurveTo(-8, 24, 10, 14, 4, -6);
    }, "#9DB4E2");
    p.mark((c) => {
      c.strokeStyle = dark;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(-34, 6);
      c.quadraticCurveTo(-18, 14, -4, 12);
      c.stroke();
    });
  });
  bib(p, 18, -40 + y, 0.12, 4, 0.8);
};

const crab: Art = (p, pose) => {
  const shell = "#F0503C";
  const dark = "#B92E27";
  const y = run(pose, 5) - 2;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      const a = pose.phase * 1.3 + i * 2.1 + (side < 0 ? 1 : 0);
      const s = Math.min(1.2, pose.stride);
      const still = s < 0.06;
      const fx = side * (25 + i * 13) + (still || pose.air ? 0 : Math.cos(a) * 11 * s);
      const fy = pose.air ? -4 + Math.sin(pose.t * 12 + i) * 5 : still ? 0 : -Math.max(0, -Math.sin(a)) * 13 * s;
      p.hose(side * (15 + i * 8), -24 + y, fx, fy, side * 9, 6, dark);
    }
  }
  const claw = (side: 0 | 1) => {
    const way = side ? 1 : -1;
    const raise = pose.arms === "up" || pose.arms === "hold" || pose.arms === "flail" ? -22 : 0;
    const wave = Math.sin(pose.t * (pose.arms === "flail" ? 24 : 7) + side * 2) * (pose.arms === "flail" ? 12 : 4);
    const x = way * 50 + (pose.arms === "forward" && side ? 10 : 0);
    const cy = -66 + y + raise + wave;
    p.hose(way * 36, -46 + y, x, cy + 10, way * 5, 8, dark);
    const snap = 0.2 + Math.abs(Math.sin(pose.t * 5 + side * 1.3)) * 0.35;
    p.at(x, cy, way * 0.25, () => {
      p.at(0, 4, -snap * way, () => p.blob((c) => {
        c.moveTo(-9 * way, 8);
        c.bezierCurveTo(-22 * way, -4, -18 * way, -26, 0, -32);
        c.bezierCurveTo(-8 * way, -18, -2 * way, -10, 3 * way, -4);
        c.closePath();
      }, shell));
      p.at(0, 4, snap * way, () => p.blob((c) => {
        c.moveTo(-9 * way, 9);
        c.bezierCurveTo(14 * way, 14, 24 * way, -8, 12 * way, -26);
        c.bezierCurveTo(10 * way, -14, 2 * way, -8, -6 * way, -6);
        c.closePath();
      }, shell));
    });
  };
  claw(0);
  const ex = Math.sin(pose.phase * 2) * 2 * Math.min(1, pose.stride);
  p.hose(-9, -54 + y, -10 + ex, -78 + y, 2, 5, shell);
  p.hose(12, -54 + y, 14 + ex, -80 + y, -2, 5, shell);
  p.blob((c) => {
    c.moveTo(-44, -36 + y);
    c.bezierCurveTo(-42, -68 + y, 42, -70 + y, 44, -36 + y);
    c.bezierCurveTo(42, -12 + y, -40, -12 + y, -44, -36 + y);
  }, shell);
  p.mark((c) => {
    c.fillStyle = "#FF8770";
    for (const [x, yy, r] of [[-28, -46, 5], [-18, -55, 3.5], [30, -48, 3.5]] as const) {
      c.beginPath();
      c.arc(x, yy + y, r, 0, Math.PI * 2);
      c.fill();
    }
  });
  eyes(p, pose, [[-10 + ex, -83 + y, 10], [14 + ex, -85 + y, 10]], 0.3, shell);
  mouth(p, pose, 6, -36 + y, 17);
  bib(p, -21, -32 + y, -0.06, 5, 0.82);
  claw(1);
};

const kevin: Art = (p, pose) => {
  const skin = "#F6C199";
  const shirt = "#D9F5EA";
  const trouser = "#37446F";
  const y = run(pose, 6);
  const back = foot(pose, 1, 23, 22);
  const front = foot(pose, 0, 23, 22);
  const arm1 = hand(pose, 1, 33);
  const hx1 = -6 + arm1.x;
  const hy1 = -76 + y + arm1.y;
  // The briefcase goes everywhere Kevin goes.
  p.hose(-6, -76 + y, hx1, hy1, arm1.bend, 8, "#AFE3D0");
  p.at(hx1, hy1 + 3, Math.sin(pose.phase) * 0.35 * Math.min(1, pose.stride), () => {
    p.hose(-5, 2, 5, 2, 4, 2.4, "#6B3A1C");
    p.blob(box(-15, 4, 30, 21, 3), "#A4592B");
    p.mark((c) => {
      c.fillStyle = SUN;
      c.fillRect(-9, 7, 4, 5);
      c.fillRect(5, 7, 4, 5);
      c.strokeStyle = "#6B3A1C";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-15, 14);
      c.lineTo(15, 14);
      c.stroke();
    });
  });
  p.hose(-7, -42 + y, back.x - 6, back.y - 7, -8, 11, "#2A3459");
  shoe(p, { ...back, x: back.x - 6 }, "#4A2C1B", 0.95);
  p.blob((c) => {
    c.moveTo(-18, -40 + y);
    c.bezierCurveTo(-24, -62 + y, -20, -84 + y, -4, -86 + y);
    c.bezierCurveTo(14, -86 + y, 20, -64 + y, 17, -40 + y);
    c.closePath();
  }, shirt);
  p.blob((c) => {
    c.moveTo(-19, -44 + y);
    c.lineTo(18, -44 + y);
    c.lineTo(15, -32 + y);
    c.lineTo(-15, -32 + y);
    c.closePath();
  }, trouser, 0);
  bib(p, -6, -59 + y, 0.02, 6, 0.85);
  p.hose(6, -40 + y, front.x + 4, front.y - 7, -8, 11, trouser);
  shoe(p, { ...front, x: front.x + 4 }, "#4A2C1B", 0.95);
  const gust = Math.min(1.3, pose.stride) * (0.9 + Math.sin(pose.t * 13) * 0.18);
  p.at(7, -83 + y, gust, () => p.blob((c) => {
    c.moveTo(-4, -1);
    c.lineTo(5, -1);
    c.lineTo(3.5, 6);
    c.lineTo(8, 29);
    c.lineTo(1, 36);
    c.lineTo(-6, 29);
    c.lineTo(-2, 6);
    c.closePath();
  }, "#2FA58A"));
  const hy = -104 + y + Math.sin(pose.phase * 2) * 1.2 * Math.min(1, pose.stride);
  p.blob(ellipse(-13, hy + 2, 5, 6), skin);
  p.blob((c) => {
    c.moveTo(-14, hy - 8);
    c.bezierCurveTo(-12, hy - 26, 18, hy - 27, 22, hy - 8);
    c.bezierCurveTo(25, hy + 4, 22, hy + 20, 6, hy + 21);
    c.bezierCurveTo(-8, hy + 21, -16, hy + 8, -14, hy - 8);
  }, skin);
  p.blob((c) => {
    c.moveTo(-17, hy + 2);
    c.bezierCurveTo(-24, hy - 22, -6, hy - 34, 12, hy - 28);
    c.bezierCurveTo(21, hy - 27, 24, hy - 18, 21, hy - 13);
    c.bezierCurveTo(12, hy - 21, 2, hy - 13, -7, hy - 13);
    c.quadraticCurveTo(-8, hy - 2, -13, hy + 2);
    c.closePath();
  }, "#6A4126");
  eyes(p, pose, [[3, hy - 2, 7], [16, hy - 2, 7]], 1.9, skin);
  p.mark((c) => {
    c.strokeStyle = INK;
    c.lineWidth = 2.6;
    c.strokeRect(-6, hy - 10, 17, 15);
    c.strokeRect(11, hy - 10, 14, 15);
    c.fillStyle = "#E79A6C";
    c.beginPath();
    c.ellipse(21, hy + 7, 4, 3, 0, 0, Math.PI * 2);
    c.fill();
  });
  mouth(p, pose, 12, hy + 13, 11);
  const arm0 = hand(pose, 0, 33);
  p.hose(-8, -76 + y, -8 + arm0.x, -76 + y + arm0.y, arm0.bend, 8, shirt);
  p.blob(ellipse(-8 + arm0.x, -76 + y + arm0.y, 5.2), skin, 0);
};

export const BODIES: readonly Body[] = [
  { draw: moose, top: [28, -134], mouth: [60, -96], face: { x: 34, y: -118, zoom: 0.62 } },
  { draw: grandma, top: [-2, -119], mouth: [12, -84], face: { x: -2, y: -97, zoom: 0.95 } },
  { draw: toast, top: [2, -112], mouth: [12, -54], face: { x: 0, y: -70, zoom: 0.62 } },
  { draw: pigeon, top: [26, -106], mouth: [48, -84], face: { x: 30, y: -86, zoom: 1.02 } },
  { draw: crab, top: [2, -96], mouth: [8, -38], face: { x: 2, y: -60, zoom: 0.56 } },
  { draw: kevin, top: [4, -132], mouth: [14, -92], face: { x: 4, y: -106, zoom: 0.92 } },
];
