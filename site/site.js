/* global document, window, localStorage, navigator, matchMedia, setTimeout, IntersectionObserver */

(() => {
	const root = document.documentElement;
	const themeButton = document.querySelector('#theme-toggle');
	const systemDark = matchMedia('(prefers-color-scheme: dark)');

	function readStoredTheme() {
		try {
			const saved = localStorage.getItem('lore-theme');
			return saved === 'light' || saved === 'dark' ? saved : null;
		} catch {
			return null;
		}
	}

	function saveTheme(mode) {
		try {
			localStorage.setItem('lore-theme', mode);
		} catch {
			// Ignore storage failures in restricted or offline file:// contexts.
		}
	}

	function syncThemeButton(isDark) {
		if (!themeButton) return;
		themeButton.setAttribute('aria-pressed', String(isDark));
		themeButton.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
		themeButton.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
	}

	const initial = readStoredTheme();
	if (initial) {
		root.dataset.theme = initial;
		syncThemeButton(initial === 'dark');
	} else {
		syncThemeButton(systemDark.matches);
	}

	systemDark.addEventListener('change', () => {
		if (!root.dataset.theme) {
			syncThemeButton(systemDark.matches);
		}
	});

	if (themeButton) {
		themeButton.addEventListener('click', () => {
			const currentDark =
				root.dataset.theme === 'dark' || (!root.dataset.theme && systemDark.matches);
			const next = currentDark ? 'light' : 'dark';
			root.dataset.theme = next;
			saveTheme(next);
			syncThemeButton(next === 'dark');
		});
	}

	// Copy buttons inside TerminalCard blocks
	for (const btn of document.querySelectorAll('.copy-btn')) {
		btn.addEventListener('click', async () => {
			const card = btn.closest('.terminal-card');
			const code = card?.querySelector('pre code');
			if (!code) return;
			const text = code.textContent ?? '';
			try {
				await navigator.clipboard.writeText(text);
				btn.textContent = 'COPIED';
			} catch {
				const range = document.createRange();
				range.selectNodeContents(code);
				const sel = window.getSelection();
				sel?.removeAllRanges();
				sel?.addRange(range);
				btn.textContent = 'SELECTED';
			}
			setTimeout(() => {
				btn.textContent = 'COPY';
			}, 1800);
		});
	}

	// Active "On this page" TOC highlighting
	const tocLinks = [...document.querySelectorAll('.toc-list a[href^="#"]')];
	if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
		const map = new Map();
		for (const link of tocLinks) {
			const id = link.getAttribute('href')?.slice(1);
			const target = id ? document.getElementById(id) : null;
			if (target) map.set(target, link);
		}
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					for (const l of tocLinks) l.removeAttribute('aria-current');
					map.get(entry.target)?.setAttribute('aria-current', 'location');
				}
			},
			{ rootMargin: '-20% 0px -65% 0px' },
		);
		for (const target of map.keys()) observer.observe(target);
	}
})();
