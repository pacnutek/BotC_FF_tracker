// This file contains the background script for the Firefox plugin. 
// It listens for events and manages the overall behavior of the extension. 
// It monitors the active tab and checks if the URL matches the specified criteria.

const monitoredUrl = "https://botc.app/"; // Replace with the desired URL

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url === monitoredUrl) {
        // Perform actions when the monitored URL is opened
        console.log(`Monitored URL opened: ${tab.url}`);
        // You can send a message to the content script if needed
        browser.tabs.sendMessage(tabId, { action: "urlMatched" });
    }
});