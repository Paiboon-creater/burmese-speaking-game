// Cute Cartoon Mascot "น้องช้างน้อย มิงกะลา" (Speaking Coach Edition)
(function (global) {
  function renderMascotSVG(mood = "happy") {
    const eyes =
      mood === "cheer" || mood === "party"
        ? `
          <path d="M44 64 Q50 56 56 64" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
          <path d="M84 64 Q90 56 96 64" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
        `
        : mood === "listen"
        ? `
          <circle cx="50" cy="62" r="6" fill="#0f172a"/>
          <circle cx="48" cy="60" r="2.2" fill="#ffffff"/>
          <circle cx="90" cy="62" r="6" fill="#0f172a"/>
          <circle cx="88" cy="60" r="2.2" fill="#ffffff"/>
        `
        : mood === "oops"
        ? `
          <path d="M45 62 Q50 67 55 62" fill="none" stroke="#0f172a" stroke-width="3.8" stroke-linecap="round"/>
          <path d="M85 62 Q90 67 95 62" fill="none" stroke="#0f172a" stroke-width="3.8" stroke-linecap="round"/>
        `
        : `
          <circle cx="50" cy="63" r="5.5" fill="#0f172a"/>
          <circle cx="48" cy="61" r="2" fill="#ffffff"/>
          <circle cx="90" cy="63" r="5.5" fill="#0f172a"/>
          <circle cx="88" cy="61" r="2" fill="#ffffff"/>
        `;

    const badge =
      mood === "listen"
        ? `<text x="104" y="34" font-size="22">🎤</text>`
        : mood === "cheer" || mood === "party"
        ? `<text x="10" y="30" font-size="18">⭐</text><text x="110" y="30" font-size="18">✨</text>`
        : mood === "oops"
        ? `<text x="106" y="34" font-size="18">💪</text>`
        : "";

    return `
      <svg class="mascot-svg" viewBox="0 0 140 140" xmlns="http://www.w3.org/2000/svg" aria-label="น้องช้างน้อยฝึกพูดพม่า">
        ${badge}
        <ellipse cx="26" cy="68" rx="20" ry="26" fill="#93c5fd" stroke="#0f172a" stroke-width="3.5"/>
        <ellipse cx="28" cy="70" rx="11" ry="16" fill="#fbcfe8"/>
        <ellipse cx="114" cy="68" rx="20" ry="26" fill="#93c5fd" stroke="#0f172a" stroke-width="3.5"/>
        <ellipse cx="112" cy="70" rx="11" ry="16" fill="#fbcfe8"/>
        <ellipse cx="70" cy="112" rx="34" ry="22" fill="#93c5fd" stroke="#0f172a" stroke-width="3.5"/>
        <ellipse cx="70" cy="115" rx="20" ry="13" fill="#e0f2fe"/>
        <circle cx="70" cy="66" r="38" fill="#bfdbfe" stroke="#0f172a" stroke-width="3.5"/>
        <path d="M56 30 Q70 14 84 30 Z" fill="#fde047" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="70" cy="18" r="4" fill="#4ade80" stroke="#0f172a" stroke-width="2.5"/>
        <ellipse cx="42" cy="75" rx="7" ry="4.5" fill="#f9a8d4" opacity="0.85"/>
        <ellipse cx="98" cy="75" rx="7" ry="4.5" fill="#f9a8d4" opacity="0.85"/>
        ${eyes}
        <path d="M60 80 Q70 90 80 80" fill="none" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M63 72 Q70 96 86 92 Q92 90 90 83 Q88 78 82 81 Q75 84 74 72" fill="#93c5fd" stroke="#0f172a" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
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

    const colors = ["#fde047", "#4ade80", "#38bdf8", "#f472b6", "#fb923c", "#a78bfa"];
    const pieces = Array.from({ length: 100 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.35,
      w: 8 + Math.random() * 6,
      h: 8 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 4.5,
      vy: 3 + Math.random() * 4.2,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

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
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frames < 120) requestAnimationFrame(tick);
      else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add("hidden");
      }
    }
    requestAnimationFrame(tick);
  }

  global.MascotUI = { renderMascotSVG, launchConfetti };
})(window);
