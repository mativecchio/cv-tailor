// El icono abre el sidepanel. Se usa onClicked, y no openPanelOnActionClick, porque
// ese clic es el que concede `activeTab` sobre la pestaña de la oferta.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.error);
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
});
