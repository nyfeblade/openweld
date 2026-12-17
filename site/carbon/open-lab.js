// Open the included print once the signed studio has mounted its Sound tab.
{
  const open = () => {
    const tab = document.querySelector('.psNavTabs [data-action="tab:Foley Lab"]')
    if (tab && document.querySelector('#psScreen canvas')) {
      observer.disconnect()
      tab.click()
    }
  }
  const observer = new MutationObserver(open)
  observer.observe(document.body, { childList: true, subtree: true })
  open()
}
