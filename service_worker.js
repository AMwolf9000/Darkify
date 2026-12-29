"use strict"
// fetch local (persistant) storage
const SL = chrome.storage.local;
let cachedUrls = SL.get(null).then(dict => {
		for (const [url, expire] of Object.entries(dict)) {
			// expire old keys to save disk space
			if ((Date.now() - expire) / 1000 / 60 / 60 / 24 >= 7) { // delete caches older than 7 days
				delete dict[url]
				SL.remove(url)
			}
		}

		return Object.keys(dict)
	})

// format url
function fUrl(href) {
	return new URL(href).hostname
}

// performs a save or remove operation on a url
async function save(href, operation) { // save data on change
	cachedUrls = await cachedUrls
	const url = fUrl(href)
	if (operation == "s") {
		SL.set({[url]: Date.now()});
		cachedUrls.push(url)
		console.log("Saved: " + url)
	} else if (operation == "r") {
		SL.remove(url);
		cachedUrls.splice(cachedUrls.indexOf(url), 1)
		console.log("Removed: " + url);
	}
}

function run(id) {
	chrome.scripting.insertCSS({
		target: { tabId: id },
		files: ['style.css']
	});
	chrome.scripting.executeScript({
		target: { tabId: id },
		files: ['main.js'],
		injectImmediately: true
	});
}

chrome.action.onClicked.addListener(async (tab) => {
	const i = (await cachedUrls).indexOf(fUrl(tab.url))
	if (i == -1) {
		run(tab.id);
		save(tab.url, "s");
	} else {
		save(tab.url, "r");
	}
});

// triggers injections (when url is saved) when page navigation happens 
chrome.webNavigation.onCommitted.addListener(async details => {	
	if ((await cachedUrls).indexOf(fUrl(details.url)) != -1 && details.parentFrameId == -1) { 
		run(details.tabId);
	}
})

chrome.runtime.onMessage.addListener((message, sender) => {
	if (message.body === "remove css") {
		chrome.scripting.removeCSS({
			target: { tabId: sender.tab.id },
			files: ['style.css']
		})
	}
})

