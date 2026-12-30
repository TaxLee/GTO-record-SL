// Hosted Netlify screens end above the attribution badge. Other hosts use document scrolling.
export function scrollPageTop() {
  const container = document.getElementById('root')
  if (container?.scrollTop) container.scrollTop = 0
  window.scrollTo(0, 0)
}
