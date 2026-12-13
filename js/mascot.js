// Cute Cartoon Space Rocket Mascot "กัปตันจรวด มิงกะลา" (SVG + Star Confetti)
(function (global) {
  function renderMascotSVG(mood = "happy") {
    const faceExpr =
      mood === "cheer" || mood === "party"
        ? `
          <path d="M58 58 Q62 53 66 58" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
          <path d="M74 58 Q78 53 82 58" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
          <path d="M62 66 Q70 74 78 66" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
        `
        : mood === "listen"
        ? `
          <circle cx="62" cy="58" r="3.4" fill="#0f172a"/>
          <circle cx="78" cy="58" r="3.4" fill="#0f172a"/>
          <circle cx="70" cy="67" r="3.5" fill="#fb7185" stroke="#0f172a" stroke-width="2"/>
        `
        : mood === "oops"
        ? `
          <path d="M59 58 Q62 61 65 58" fill="none" stroke="#0f172a" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M75 58 Q78 61 81 58" fill="none" stroke="#0f172a" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M64 68 Q70 64 76 68" fill="none" stroke="#0f172a" stroke-width="2.8" stroke-linecap="round"/>
        `
        : `
          <circle cx="62" cy="58" r="3.2" fill="#0f172a"/>
          <circle cx="61" cy="57" r="1.2" fill="#ffffff"/>
          <circle cx="78" cy="58" r="3.2" fill="#0f172a"/>
          <circle cx="77" cy="57" r="1.2" fill="#ffffff"/>
          <path d="M63 66 Q70 72 77 66" fill="none" stroke="#0f172a" stroke-width="2.8" stroke-linecap="round"/>
        `;

    const sideDecor =
      mood === "listen"
        ? `<text x="104" y="34" font-size="22">📡</text><text x="12" y="38" font-size="18">🎤</text>`
        : mood === "party" || mood === "cheer"
        ? `<text x="10" y="30" font-size="20">⭐</text><text x="108" y="30" font-size="20">✨</text><text x="108" y="102" font-size="18">🪐</text>`
        : mood === "oops"
        ? `<text x="106" y="36" font-size="20">💫</text>`
        : `<text x="14" y="32" font-size="16">✨</text><text x="110" y="42" font-size="16">⭐</text>`;

    const flameOuter =
      mood === "party" || mood === "cheer"
        ? `<path d="M54 104 Q70 138 86 104 Z" fill="#fb923c" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>
           <path d="M61 104 Q70 126 79 104 Z" fill="#fde047"/>`
        : `<path d="M58 104 Q70 130 82 104 Z" fill="#fb923c" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>
           <path d="M64 104 Q70 120 76 104 Z" fill="#fde047"/>`;

    return `
      <svg class="mascot-svg mood-${mood}" viewBox="0 0 140 140" xmlns="http://www.w3.org/2000/svg" aria-label="กัปตันจรวด มิงกะลา">
        ${sideDecor}
        <!-- Thruster Flame -->
        <g class="rocket-flame">${flameOuter}</g>

        <!-- Left & Right Fins -->
        <path d="M44 76 L24 102 L46 98 Z" fill="#f43f5e" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M96 76 L116 102 L94 98 Z" fill="#f43f5e" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>

        <!-- Engine Nozzle -->
        <rect x="55" y="96" width="30" height="10" rx="4" fill="#64748b" stroke="#0f172a" stroke-width="3"/>

        <!-- Rocket Body -->
        <path d="M70 12 C92 26 98 58 94 98 L46 98 C42 58 48 26 70 12 Z" fill="#ffffff" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>

        <!-- Nose Cone -->
        <path d="M70 12 C81 20 88 30 91 38 L49 38 C52 30 59 20 70 12 Z" fill="#f43f5e" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>

        <!-- Bottom Stripe -->
        <path d="M47 86 L93 86 L94 98 L46 98 Z" fill="#38bdf8" stroke="#0f172a" stroke-width="3"/>

        <!-- Porthole Window + Smiling Pilot Face -->
        <circle cx="70" cy="61" r="19" fill="#bae6fd" stroke="#0f172a" stroke-width="3.5"/>
        <circle cx="70" cy="61" r="15" fill="#e0f2fe"/>
        <ellipse cx="58" cy="64" rx="3.2" ry="2" fill="#f9a8d4" opacity="0.85"/>
        <ellipse cx="82" cy="64" rx="3.2" ry="2" fill="#f9a8d4" opacity="0.85"/>
        ${faceExpr}
      </svg>
    `;
  }

  function launchConfetti() {
    const canvas = document.getElementById("confettiCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.classList.remove("hidden");

    const colors = ["#fde047", "#38bdf8", "#4ade80", "#f472b6", "#fb923c", "#c084fc"];
    const pieces = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.35,
      size: 6 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 4.8,
      vy: 3 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
      isStar: Math.random() > 0.4,
    }));

    function drawStar(c, r) {
      c.beginPath();
      for (let i = 0; i < 5; i++) {
        c.lineTo(Math.cos(((18 + i * 72) * Math.PI) / 180) * r, -Math.sin(((18 + i * 72) * Math.PI) / 180) * r);
        c.lineTo(Math.cos(((54 + i * 72) * Math.PI) / 180) * (r * 0.45), -Math.sin(((54 + i * 72) * Math.PI) / 180) * (r * 0.45));
      }
      c.closePath();
      c.fill();
    }

    let frames = 0;
    function tick() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.isStar) drawStar(ctx, p.size);
        else ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      });
      if (frames < 125) requestAnimationFrame(tick);
      else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add("hidden");
      }
    }
    requestAnimationFrame(tick);
  }

  global.MascotUI = { renderMascotSVG, launchConfetti };
})(window);
