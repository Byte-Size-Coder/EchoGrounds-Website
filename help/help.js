const input = document.querySelector('#q')
const cards = [...document.querySelectorAll('.tile, .answers details')]
const filters = [...document.querySelectorAll('.filters select')]
const params = new URLSearchParams(location.search)
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const status = document.createElement('p')
status.setAttribute('role','status')
document.querySelector('.filters')?.append(status)
if (input && document.querySelector('.library')) {
  const library = document.querySelector('.library')
  if (!filters.length) library.prepend(status)
  input.value = params.get('q') || ''
  function search() {
    const terms = normalize(input.value).trim().split(/\s+/)
    let count = 0
    for (const card of cards) {
      const body = normalize(card.textContent + ' ' + (card.dataset.text || ''))
      card.hidden = filters.some(f => f.value && f.value !== card.dataset[f.name]) ||
        !terms.every(term => body.includes(term))
      if (!card.hidden) count++
    }
    for (const section of library.querySelectorAll('section,.answers')) {
      section.hidden = !section.querySelector('.tile:not([hidden]),details:not([hidden])')
      if (section.matches('.answers')) section.previousElementSibling.hidden = section.hidden
    }
    status.textContent = count ? count + (count === 1 ? ' result' : ' results') :
      'No results. Clear filters or try another word.'
  }
  input.addEventListener('input',search)
  filters.forEach(f => f.addEventListener('change',search))
  input.form.addEventListener('submit',event => {
    event.preventDefault()
    status.tabIndex = -1
    status.focus()
  })
  search()
}
