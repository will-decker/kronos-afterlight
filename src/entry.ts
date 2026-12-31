// The water study runs on its own. Opening it never loads Three, the
// movie player, or the rest of the camera assembly.
if (new URLSearchParams(location.search).get('lab') === 'lake') {
  document.documentElement.classList.add('water-study')
  void import('./shore/study')
} else void import('./main')
