// ==========================================================================
// Projects stack: small product windows piled up, the front one captioned.
// Next sends the front window out the way you're going and tucks it in at
// the back; previous pulls the back one out and lays it on top. Every move
// can be interrupted: a new press retargets from wherever things are.
// ==========================================================================

(function () {
    const stack = document.getElementById('pstack');
    if (!stack) return;

    const show = stack.closest('.pshow');
    const cards = Array.from(stack.querySelectorAll('.pwin'));
    const caps = Array.from(show.querySelectorAll('.pcap'));
    const picks = Array.from(show.querySelectorAll('.ppick'));
    const prevBtn = document.getElementById('pstack-prev');
    const nextBtn = document.getElementById('pstack-next');
    const nowEl = document.getElementById('pstack-now');
    const statusEl = document.getElementById('pstack-status');
    const n = cards.length;
    if (n < 2) return;

    const DEPTH = 4;               // windows visible behind the front one
    const OUT_MS = 220;            // first leg of a window leaving or arriving
    const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const SPRING = 'cubic-bezier(0.175, 0.885, 0.32, 1.1)';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    let order = cards.map((_, i) => i);     // order[position] = window index
    const timers = new Map();

    const shades = cards.map(card => {
        const shade = document.createElement('span');
        shade.className = 'pwin-shade';
        shade.setAttribute('aria-hidden', 'true');
        card.appendChild(shade);
        return shade;
    });

    function side() {
        return document.documentElement.getAttribute('dir') === 'rtl' ? -1 : 1;
    }

    // Behind windows step up and toward the far side, a little smaller
    function pose(pos) {
        const k = Math.min(pos, DEPTH);
        const s = side();
        return {
            transform: `translate(${s * k * 4.5}%, ${-k * 3.6}%) scale(${1 - k * 0.05})`,
            z: 50 - pos,
            shade: pos === 0 ? 0 : Math.min(0.12 + k * 0.1, 0.5),
            opacity: pos > DEPTH ? 0 : 1
        };
    }

    // Off to the near side: next sends the front window out this way, previous
    // brings a window in from here, so things always move the way you're going
    function outPose(step) {
        const s = side();
        return `translate(${-s * (64 + step * 6)}%, ${4 + step * 2}%) rotate(${-s * 5}deg) scale(0.96)`;
    }

    function setCard(i, transform, z, shade, opacity, transition) {
        const card = cards[i];
        card.style.transition = transition || '';
        card.style.transform = transform;
        card.style.zIndex = z;
        card.style.opacity = opacity;
        shades[i].style.opacity = shade;
    }

    function place(i, transition) {
        const p = pose(order.indexOf(i));
        setCard(i, p.transform, p.z, p.shade, p.opacity, transition);
    }

    function clearTimer(i) {
        clearTimeout(timers.get(i));
        timers.delete(i);
    }

    function syncLabels(dir) {
        const front = order[0];
        cards.forEach((card, i) => {
            const isFront = i === front;
            card.classList.toggle('is-front', isFront);
            card.setAttribute('aria-hidden', String(!isFront));
            card.inert = !isFront;
        });

        caps.forEach((cap, i) => {
            const isFront = i === front;
            if (isFront && !cap.classList.contains('is-front')) {
                // Start the incoming caption on the side it comes from
                cap.style.transition = 'none';
                cap.style.setProperty('--from', `${12 * dir * side()}px`);
                void cap.offsetWidth;
                cap.style.transition = '';
            } else if (!isFront && cap.classList.contains('is-front')) {
                cap.style.setProperty('--from', `${-12 * dir * side()}px`);
            }
            cap.classList.toggle('is-front', isFront);
            cap.setAttribute('aria-hidden', String(!isFront));
            cap.inert = !isFront;
        });

        picks.forEach((pick, i) => {
            if (i === front) pick.setAttribute('aria-current', 'true');
            else pick.removeAttribute('aria-current');
        });

        if (nowEl) nowEl.textContent = String(front + 1).padStart(2, '0');
        const name = caps[front].querySelector('.pcap-name');
        return name ? name.textContent : '';
    }

    function announce(text) {
        if (statusEl) statusEl.textContent = `${text}, ${order[0] + 1} of ${n}`;
    }

    // Move the stack by delta (positive: next, negative: previous)
    function go(delta, opts = {}) {
        delta = ((delta % n) + n) % n;
        if (delta > n / 2) delta -= n;
        if (delta === 0) return;

        const old = order.slice();
        const shift = ((delta % n) + n) % n;
        order = old.slice(shift).concat(old.slice(0, shift));
        const dir = delta > 0 ? 1 : -1;
        const name = syncLabels(dir);
        if (!opts.silent) announce(name);

        if (reduced.matches) {
            cards.forEach((_, i) => { clearTimer(i); place(i, 'none'); });
            return;
        }

        // Next: the old front windows leave. Previous: the old back ones arrive.
        const movers = dir > 0 ? old.slice(0, delta) : old.slice(n + delta);

        cards.forEach((_, i) => {
            if (movers.includes(i)) return;
            clearTimer(i);
            place(i);
        });

        movers.forEach((i, step) => {
            clearTimer(i);
            const p = pose(order.indexOf(i));
            const leg = `transform ${OUT_MS}ms ${EASE}, opacity 0.3s ${EASE}`;
            // Leaving windows stay on top on the way out. Arriving ones slip out
            // from under the pile first, then come over it
            const z = dir > 0 ? 60 + movers.length - step : 0;
            setCard(i, outPose(step), z, dir > 0 ? 0 : p.shade, 1, leg);
            timers.set(i, setTimeout(() => {
                timers.delete(i);
                place(i, dir > 0 ? '' : `transform 0.42s ${SPRING}, opacity 0.3s ${EASE}`);
            }, OUT_MS - 40 + step * 30));
        });
    }

    function next() { go(1); }
    function prev() { go(-1); }

    // ---------------------------------------------------------------- input

    let drag = null;
    let suppressClick = false;

    stack.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, moved: false, t: e.timeStamp, samples: [] };
    });

    stack.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.moved) {
            if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
            drag.moved = true;
            stack.setPointerCapture(drag.id);
            stack.classList.add('is-dragging');
            clearTimer(order[0]);
        }
        drag.dx = dx;
        drag.samples.push({ x: e.clientX, t: e.timeStamp });
        if (drag.samples.length > 6) drag.samples.shift();
        if (reduced.matches) return;

        // Follow the finger, then resist past half the width
        const limit = stack.clientWidth * 0.5;
        const ax = Math.abs(dx);
        const eased = ax <= limit ? ax : limit + (ax - limit) * 0.25;
        const x = Math.sign(dx) * eased;
        const front = cards[order[0]];
        front.style.transition = 'none';
        front.style.transform = `translateX(${x}px) rotate(${x * 0.02}deg)`;
    });

    function endDrag(e, cancelled) {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        if (!d.moved) return;
        stack.classList.remove('is-dragging');
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);

        let v = 0;
        if (d.samples.length > 1) {
            const a = d.samples[0];
            const b = d.samples[d.samples.length - 1];
            v = (b.x - a.x) / Math.max(1, b.t - a.t);
        }
        const forward = -side();
        const passed = Math.abs(d.dx) > 60 || Math.abs(v) > 0.45;
        if (!cancelled && passed) {
            if (Math.sign(d.dx || v) === forward) next(); else prev();
        } else {
            place(order[0], `transform 0.42s ${SPRING}`);
        }
    }

    stack.addEventListener('pointerup', e => endDrag(e, false));
    stack.addEventListener('pointercancel', e => endDrag(e, true));

    stack.addEventListener('click', () => {
        if (suppressClick) return;
        next();
    });

    stack.addEventListener('keydown', e => {
        const fwd = side() > 0 ? 'ArrowRight' : 'ArrowLeft';
        const back = side() > 0 ? 'ArrowLeft' : 'ArrowRight';
        if (e.key === fwd || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); }
        else if (e.key === back) { e.preventDefault(); prev(); }
        else if (e.key === 'Home') { e.preventDefault(); go(order.indexOf(0)); }
        else if (e.key === 'End') { e.preventDefault(); go(order.indexOf(n - 1)); }
    });

    if (nextBtn) nextBtn.addEventListener('click', next);
    if (prevBtn) prevBtn.addEventListener('click', prev);

    picks.forEach((pick, i) => {
        pick.addEventListener('click', () => go(order.indexOf(i)));
    });

    // A switch to Arabic flips the pile to the other side
    new MutationObserver(() => {
        cards.forEach((_, i) => { clearTimer(i); place(i, 'none'); });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] });

    // ---------------------------------------------------------------- start

    show.classList.add('is-ready');
    syncLabels(1);
    cards.forEach((_, i) => place(i, 'none'));
})();
