import { MathUtils } from './vendor/three.module.js';

// Smooth close/hold/release intervals, measured in seconds from companion:cue.
const {smoothstep} = MathUtils;
const pulse = (t, a, b, c, d) => smoothstep(t, a, b) * (1 - smoothstep(t, c, d));

export function createRigCue(season, canPlay) {
  const spring = season === 'spring';
  let cue = null;
  function clear() { cue = null; }

  document.addEventListener('companion:cue', ({detail}) => {
    if (detail?.season !== season) return;
    if (detail.kind === 'clear') return clear();
    if (!canPlay()) return;
    if (detail.kind === 'tap') {
      // A high five may arrive while the animal is still speaking.
      (cue ??= {}).tap = performance.now();
    } else if (detail.kind === 'cheer' || detail.kind === 'rest') {
      cue = {kind: detail.kind, start: performance.now()};
    }
  });

  function wrapRender(rig, head, render) {
    const ear = rig.getObjectByName('Ear_R');
    const joint = rig.getObjectByName(spring ? 'Arm_R' : 'TailCurl');
    if (!ear || !joint) return render;
    const pivots = [head, ear, joint];
    const rotations = pivots.map(pivot => pivot.quaternion.clone());
    const lids = [];
    rig.traverse(node => {
      if (node.morphTargetInfluences?.length) lids.push(node.morphTargetInfluences);
    });
    const weights = new Array(lids.length);

    return function renderPose() {
      if (!cue) return render();
      const now = performance.now();
      const t = (now - (cue.start ?? -Infinity)) / 1000;
      const response = (now - (cue.tap ?? -Infinity)) / 1000;
      if (t >= 3.28 && response >= .75) {
        clear();
        return render();
      }

      // Use the current pose for one draw, preserving the mixer's cached pose and drag.
      pivots.forEach((pivot, i) => rotations[i].copy(pivot.quaternion));
      const resting = cue.kind === 'rest';
      const tap = pulse(response, 0, .22, .31, .75);
      const down = resting ? pulse(t, .35, .94, 1.42, 2.27) : 0;
      const tilt = resting ? 0 : pulse(t, .42, 1.02, 1.55, 2.46);
      const nod = resting ? .096 * down - .028 * pulse(t, 1.64, 2.32, 2.46, 3.28)
        : .076 * pulse(t, .17, .42, .45, .79) + (spring ? .022 : -.049) * tilt;
      head.rotation.x += nod + .065 * tap;
      head.rotation.y += spring ? .035 * tilt - .012 * down : -.061 * (tilt + down);
      head.rotation.z += .072 * down + (spring ? .052 : -.129) * tilt;
      ear.rotateZ((spring ? -.084 : -.137) * pulse(t, .42, .71, .745, 1.052) - .075 * tap);
      if (spring) {
        // Bound the foreleg rotation even when a high five overlaps a wave.
        const wave = resting ? .32 * down : .8 * pulse(t, .35, .92, 1.73, 2.34)
          + .11 * pulse(t, 1.05, 1.21, 1.25, 1.49);
        const lift = Math.max(wave, tap);
        joint.rotateZ(.119 * lift);
        joint.rotateX(-.073 * lift);
      } else {
        // The fox curls its tail and keeps both paws planted.
        joint.rotateZ((resting ? .034 : -.125) * pulse(t, .27, .87, 1.33, 2.34) - .055 * tap);
      }

      // Let the gesture take over the eyelids, then fade back into natural blinks.
      const eyes = resting ? pulse(t, .46, .91, 1.44, 2.17) : pulse(t, .205, .318, .378, .535);
      const blink = Math.max(eyes, pulse(response, 0, .135, .18, .455));
      const natural = 1 - pulse(t, 0, .2, 2.24, 2.54);
      lids.forEach((lid, i) => {
        weights[i] = lid[0];
        lid[0] = Math.max(blink, natural * lid[0]);
      });
      try {
        render();
      } finally {
        pivots.forEach((pivot, i) => pivot.quaternion.copy(rotations[i]));
        lids.forEach((lid, i) => { lid[0] = weights[i]; });
      }
    };
  }
  return {clear, wrapRender};
}
