import React from "react";

// Textbook diagrams. One outline, the parts inside it, labels outside on
// leader lines. Not a cluster of circles.

const ink = "#2a241f";
const paper = "#f6f1e7";
const line = { fill: "none", stroke: ink, strokeWidth: 1.6, strokeLinecap: "round" };

function Lead({ x, y, tx, ty, text, anchor = "start" }) {
  return (
    <g>
      <line x1={x} y1={y} x2={tx} y2={ty} stroke={ink} strokeWidth="1.15" />
      <circle cx={tx} cy={ty} r="2.4" fill={ink} />
      <text x={x} y={y} textAnchor={anchor} fontSize="15" fill={ink} dy="-6">{text}</text>
    </g>
  );
}

function Frame({ label, children, box }) {
  return (
    <svg viewBox={box} role="img" aria-label={label} className="vtx-svg">
      <title>{label}</title>
      {children}
    </svg>
  );
}

function Brain() {
  return (
    <Frame label="Human brain, lateral view" box="0 0 880 540">
      <path fill={paper} stroke={ink} strokeWidth="2.6" strokeLinejoin="round" d="M150 262 C142 176 196 96 292 70 C392 42 512 52 610 102 C690 142 724 204 708 262 C696 304 652 322 600 336 C560 372 486 398 392 386 C292 372 198 340 162 292 C148 274 148 270 150 262 Z" />
      <path {...line} d="M430 66 C408 130 386 196 392 268" />
      <path {...line} d="M178 268 C270 248 372 272 520 332" />
      <path {...line} d="M590 112 C566 168 552 214 572 276" />
      <path {...line} stroke="#b7aa9a" d="M230 150 C280 132 330 150 360 186" />
      <path {...line} stroke="#b7aa9a" d="M250 196 C310 184 360 206 390 240" />
      <path {...line} stroke="#b7aa9a" d="M470 120 C520 108 570 140 590 186" />
      <path {...line} stroke="#b7aa9a" d="M250 310 C320 300 390 322 450 348" />
      <path fill="#efe6d4" stroke={ink} strokeWidth="2.3" d="M548 328 C612 306 708 328 742 392 C764 438 712 488 628 486 C552 484 508 440 524 384 C532 354 536 338 548 328 Z" />
      <path {...line} d="M566 368 C630 356 700 378 726 412" />
      <path {...line} d="M552 404 C620 390 682 414 706 446" />
      <path {...line} d="M568 436 C620 424 664 442 684 466" />
      <path fill="#fbf7f0" stroke={ink} strokeWidth="2.3" d="M456 348 C498 372 504 424 486 478 L458 522 L414 522 C404 468 398 404 428 352 Z" />
      <Lead x="36" y="168" tx="250" ty="168" text="Frontal lobe" />
      <Lead x="470" y="40" tx="500" ty="118" text="Parietal lobe" anchor="middle" />
      <Lead x="820" y="168" tx="650" ty="190" text="Occipital lobe" anchor="end" />
      <Lead x="36" y="360" tx="280" ty="340" text="Temporal lobe" />
      <Lead x="820" y="430" tx="680" ty="420" text="Cerebellum" anchor="end" />
      <Lead x="300" y="522" tx="440" ty="470" text="Brainstem" anchor="end" />
    </Frame>
  );
}

function Heart() {
  return (
    <Frame label="Human heart" box="0 0 760 560">
      <path fill={paper} stroke={ink} strokeWidth="2.6" d="M380 150 C380 108 450 86 492 122 C548 92 624 140 604 206 C650 262 628 360 536 430 C470 484 380 508 380 508 C380 508 290 484 224 430 C132 360 110 262 156 206 C136 140 212 92 268 122 C310 86 380 108 380 150 Z" />
      <path {...line} strokeWidth="2" d="M380 168 L380 470" />
      <path {...line} strokeWidth="2" d="M196 300 C280 286 470 286 564 300" />
      <path fill="none" stroke={ink} strokeWidth="2.2" d="M330 118 C300 70 250 58 228 96" />
      <path fill="none" stroke={ink} strokeWidth="2.2" d="M430 118 C460 64 530 48 560 96" />
      <path fill="none" stroke={ink} strokeWidth="2.2" d="M492 122 C520 150 500 188 468 196" />
      <Lead x="48" y="250" tx="250" ty="250" text="Right atrium" />
      <Lead x="48" y="400" tx="250" ty="380" text="Right ventricle" />
      <Lead x="700" y="230" tx="500" ty="240" text="Left atrium" anchor="end" />
      <Lead x="700" y="400" tx="500" ty="390" text="Left ventricle" anchor="end" />
      <Lead x="200" y="70" tx="250" ty="100" text="Vena cava" />
      <Lead x="620" y="64" tx="520" ty="90" text="Aorta" anchor="end" />
      <Lead x="620" y="150" tx="500" ty="170" text="Pulmonary artery" anchor="end" />
    </Frame>
  );
}

function Eye() {
  return (
    <Frame label="Human eye, section" box="0 0 860 420">
      <path fill={paper} stroke={ink} strokeWidth="2.6" d="M120 210 C120 120 250 78 400 78 C590 78 740 130 740 210 C740 300 590 348 400 348 C250 348 120 300 120 210 Z" />
      <path fill="#fbf7f0" stroke={ink} strokeWidth="2" d="M168 210 C168 150 230 118 300 130 C348 138 360 178 360 210 C360 246 340 286 292 294 C226 304 168 270 168 210 Z" />
      <ellipse cx="250" cy="210" rx="36" ry="34" fill="#efe6d4" stroke={ink} strokeWidth="2" />
      <circle cx="250" cy="210" r="14" fill={ink} />
      <path fill="#f3ecdf" stroke={ink} strokeWidth="2" d="M300 188 C340 176 390 176 420 196 C400 210 400 214 420 228 C386 246 338 246 300 232 Z" />
      <path {...line} d="M520 96 C500 160 500 260 520 330" />
      <path fill="none" stroke={ink} strokeWidth="2.2" d="M700 210 C760 196 800 206 824 230" />
      <Lead x="40" y="120" tx="150" ty="170" text="Cornea" />
      <Lead x="40" y="300" tx="230" ty="246" text="Iris" />
      <Lead x="250" y="40" tx="250" ty="196" text="Pupil" anchor="middle" />
      <Lead x="430" y="70" tx="370" ty="190" text="Lens" />
      <Lead x="620" y="80" tx="520" ty="140" text="Retina" anchor="end" />
      <Lead x="620" y="360" tx="430" ty="280" text="Vitreous humour" anchor="end" />
      <Lead x="800" y="300" tx="760" ty="214" text="Optic nerve" anchor="end" />
    </Frame>
  );
}

function Neuron() {
  return (
    <Frame label="Neuron" box="0 0 880 420">
      <circle cx="210" cy="210" r="54" fill={paper} stroke={ink} strokeWidth="2.4" />
      <circle cx="198" cy="204" r="16" fill="none" stroke={ink} strokeWidth="1.6" />
      <path {...line} strokeWidth="2" d="M168 176 C120 140 90 150 60 120" />
      <path {...line} strokeWidth="2" d="M160 168 C100 120 70 90 40 96" />
      <path {...line} strokeWidth="2" d="M156 200 C90 190 60 210 30 200" />
      <path {...line} strokeWidth="2" d="M164 236 C110 250 80 290 48 300" />
      <path {...line} strokeWidth="2" d="M190 256 C160 310 130 330 90 348" />
      <path fill="none" stroke={ink} strokeWidth="3" d="M264 210 C360 210 400 150 470 150 C560 150 590 210 680 210" />
      <path {...line} d="M330 210 V168 M400 186 V150 M480 150 V112 M560 176 V140 M640 210 V168" />
      <path {...line} strokeWidth="2" d="M680 210 L760 160 M680 210 L770 210 M680 210 L760 262" />
      <Lead x="40" y="70" tx="150" ty="160" text="Dendrites" />
      <Lead x="80" y="250" tx="190" ty="230" text="Cell body" />
      <Lead x="470" y="70" tx="480" ty="140" text="Axon" anchor="middle" />
      <Lead x="560" y="300" tx="560" ty="186" text="Myelin sheath" anchor="middle" />
      <Lead x="820" y="150" tx="750" ty="170" text="Axon terminals" anchor="end" />
    </Frame>
  );
}

function Cell() {
  return (
    <Frame label="Plant cell" box="0 0 820 520">
      <rect x="70" y="50" width="620" height="400" rx="18" fill="#e7f0dc" stroke={ink} strokeWidth="8" />
      <rect x="96" y="76" width="568" height="348" rx="10" fill="#f4f8ee" stroke={ink} strokeWidth="2" />
      <ellipse cx="400" cy="270" rx="200" ry="120" fill="#f7f1c8" stroke={ink} strokeWidth="2" />
      <circle cx="250" cy="180" r="46" fill={paper} stroke={ink} strokeWidth="2" />
      <circle cx="244" cy="176" r="14" fill="none" stroke={ink} strokeWidth="1.6" />
      <ellipse cx="520" cy="170" rx="34" ry="16" fill="#b7d39a" stroke={ink} strokeWidth="1.6" transform="rotate(-20 520 170)" />
      <ellipse cx="560" cy="230" rx="34" ry="16" fill="#b7d39a" stroke={ink} strokeWidth="1.6" transform="rotate(25 560 230)" />
      <ellipse cx="250" cy="330" rx="28" ry="14" fill="#e7d2a8" stroke={ink} strokeWidth="1.6" />
      <ellipse cx="330" cy="360" rx="22" ry="12" fill="#e7d2a8" stroke={ink} strokeWidth="1.6" />
      <Lead x="40" y="40" tx="90" ty="70" text="Cell wall" />
      <Lead x="140" y="110" tx="160" ty="120" text="Cell membrane" />
      <Lead x="250" y="70" tx="250" ty="140" text="Nucleus" anchor="middle" />
      <Lead x="700" y="150" tx="560" ty="180" text="Chloroplast" anchor="end" />
      <Lead x="400" y="500" tx="400" ty="360" text="Vacuole" anchor="middle" />
      <Lead x="700" y="360" tx="340" ty="350" text="Mitochondrion" anchor="end" />
    </Frame>
  );
}

function Flower() {
  return (
    <Frame label="Flower, longitudinal section" box="0 0 760 540">
      <path fill="#d9ecb8" stroke={ink} strokeWidth="2" d="M250 470 C230 360 250 280 310 250 L450 250 C510 280 530 360 510 470 Z" />
      <path fill="#f6c9d4" stroke={ink} strokeWidth="2" d="M310 250 C220 230 140 140 180 80 C250 40 330 110 360 190 Z" />
      <path fill="#f6c9d4" stroke={ink} strokeWidth="2" d="M450 250 C540 230 620 140 580 80 C510 40 430 110 400 190 Z" />
      <path fill="#f3e2a4" stroke={ink} strokeWidth="2" d="M330 250 C300 180 330 120 380 100 C430 120 460 180 430 250 Z" />
      <path {...line} strokeWidth="2" d="M360 250 V150 M400 250 V150" />
      <circle cx="360" cy="140" r="10" fill="#e7c84a" stroke={ink} strokeWidth="1.4" />
      <circle cx="400" cy="140" r="10" fill="#e7c84a" stroke={ink} strokeWidth="1.4" />
      <path fill="#f7f3ea" stroke={ink} strokeWidth="2" d="M370 250 C360 200 372 160 380 140 C388 160 400 200 390 250 Z" />
      <circle cx="380" cy="168" r="8" fill="#f0d0dc" stroke={ink} strokeWidth="1.4" />
      <Lead x="40" y="140" tx="200" ty="140" text="Petal" />
      <Lead x="40" y="360" tx="270" ty="360" text="Sepal" />
      <Lead x="620" y="140" tx="400" ty="145" text="Anther" anchor="end" />
      <Lead x="620" y="230" tx="410" ty="210" text="Filament" anchor="end" />
      <Lead x="620" y="330" tx="386" ty="210" text="Carpel" anchor="end" />
      <Lead x="380" y="520" tx="380" ty="460" text="Pedicel" anchor="middle" />
    </Frame>
  );
}

const DIAGRAMS = { brain: Brain, heart: Heart, eye: Eye, neuron: Neuron, cell: Cell, flower: Flower };

export default function TextbookDiagram({ kind }) {
  const Diagram = DIAGRAMS[kind];
  if (!Diagram) return null;
  return (
    <div className="vtx-diagram">
      <Diagram />
    </div>
  );
}
