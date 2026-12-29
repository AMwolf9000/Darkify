/* TODO:
 * keep contrast between elements
 * speed up with the help of libraries & caching
*/

(() => {
"use strict"

// check if script has run (e.g. state stored in bfcache)
const run_key = "darkify_has_run"

if (window[run_key]) {
	return
} else {
	window[run_key] = true
}


const darkifyDefaultSheet = new CSSStyleSheet()
// should match style.css
let darkifyDefaultCSS = `
	* {
		color: white !important;
		background-color: transparent !important;
		border-color: white !important;
		outline-color: white !important;
		text-decoration-color: currentColor !important;
		text-emphasis-color: currentColor !important;
		
		caret-color: white !important;
		
		column-rule-color: currentColor !important;
		row-rule-color: currentColor !important;			

		scrollbar-color: rgb(42, 42, 42) rgb(106, 106, 106) !important;
	}
	body, html {
		background-color: black !important;
	}
	a {
		color: blue !important;
	}
	a:visited {
		color: purple !important;
	}
	img, video, svg {
		filter: brightness(0.7) !important;
	}
`
darkifyDefaultSheet.replaceSync(darkifyDefaultCSS)
// use of adopted styleSheets to not need to inject into DOM
document.adoptedStyleSheets.push(darkifyDefaultSheet)

// important variables and css declaration config
const sheetsDone = new Set()
// anything in this set stops parsing early, having "" allows for more efficient looping
const cssKeywords = new Set(["none", "transparent", "currentcolor", "initial", "inherit", "unset", "revert", ""])
const searchedProperties = new Map([
	["color", {
		cssProperty: "color",
		baseColor: [255, 255, 255],
		maxRGBDifference: 30
	}],
	["background", {
		cssProperty: "background",
		baseColor: [0, 0, 0],
		maxRGBDifference: 30
	}],
	["backgroundColor", {
		cssProperty: "background-color",
		baseColor: [0, 0, 0],
		maxRGBDifference: 30
	}],
	["backgroundImage", {
		cssProperty: "background-image",
		baseColor: [0, 0, 0],
		maxRGBDifference: 30
	}],
	["borderColor", {
		cssProperty: "border-color",
		baseColor: [255, 255, 255],
		maxRGBDifference: 30
	}],
	["outlineColor", {
		cssProperty: "outline-color",
		baseColor: [255, 255, 255],
		maxRGBDifference: 30
	}]
])

const cache = Object.fromEntries(searchedProperties.keys().map(key => [key, {}]))
// helper functions =============================================
function darkenRGB(r, g, b, f) {
    const nf = 1 - f
    return [r * nf, g * nf, b * nf].map(v => Math.round(v))
}

// convert raw styles to standardized versions for parsing
function initDummy() {
    const dummy = document.createElement("div")
    dummy.style.display = "none";

	new MutationObserver(mutationList => {
		for (const mutationRecord of mutationList) {
			console.log(mutationRecord)
			for (const node of mutationRecord.removedNodes) {
				if (node === dummy) document.documentElement.appendChild(dummy)
			}
		}
	}).observe(document.documentElement, {childList: true});

    document.documentElement.appendChild(dummy);
    const computed = getComputedStyle(dummy);
	dummy.classList.add("dark")
    return (property, value) => {
		dummy.style.setProperty(property, value, "important")
		const normValue = computed[property]
		dummy.style.removeProperty(property)
		return normValue
    }
}
const normalizeStyle = initDummy()

// convert different color syntaxes to rgba
function initCanvas () {
	const oc = new OffscreenCanvas(1, 1) 
	const ctx = oc.getContext("2d", {alpha: true, willReadFrequently: true, colorSpace: "srgb"})
	return (cssColor) => {
		ctx.clearRect(0, 0, 1, 1)
		ctx.fillStyle = cssColor
		ctx.fillRect(0, 0, 1, 1)
		return ctx.getImageData(0, 0, 1, 1).data
	}
}
const getColorData = initCanvas()

// orchestartor for the functions that normalize and change complicated style syntax
function parseColorSyntax(prop, val) {
	const ctx = searchedProperties.get(prop)
	// normalize values
	const norm = normalizeStyle(ctx.cssProperty, val)
	// extract matches
	return norm.replaceAll(/(rgb|rgba|lab|lch|oklab|oklch|color)\(.*?\)/gms, match => {
		const [r, g, b, a] = getColorData(match)
		
		const maxDif = ctx.maxRGBDifference

		const [xr, xg, xb] = (Math.abs(r - g) > maxDif || Math.abs(g - b) > maxDif) ? darkenRGB(r, g, b, .2) : ctx.baseColor

		return a < 255 ? `rgba(${xr},${xg},${xb},${(a / 255).toFixed(2)})` : `rgb(${xr},${xg},${xb})`
	})
}

function styleSheetToText(sheet) {
	return Array.from(sheet.cssRules)
				.map(rule => rule.cssText)
				.join("")
}
function waitForElement(elementSelector) {
	return new Promise(async resolve => {
		let elem = document.querySelector(elementSelector)
		while (!elem) {
			await new Promise(r => setTimeout(r, 100))
			elem = document.querySelector(elementSelector)
		}
		resolve(elem)
	})
}
// ==========================================



function setDefaultSheetPriority(priority) {
	const hasImportant = darkifyDefaultCSS.includes("!important")
	if (priority === 0 && hasImportant) {
		darkifyDefaultCSS = darkifyDefaultCSS.replaceAll("!important", "")
	} else if (priority === 1 && !hasImportant) {
		darkifyDefaultCSS = darkifyDefaultCSS.replaceAll(";", "!important;")
	}
	// holds live reference, simply update it to apply changes
	darkifyDefaultSheet.replaceSync(darkifyDefaultCSS)
}

const sheetQueue = []
let sheetIsParsing = false
// sets default sheet priority to !important when parsing
async function checkSheetQueue() {
	if (!sheetQueue.length || sheetIsParsing) return
	sheetIsParsing = true
	setDefaultSheetPriority(1)
	let sheet = null
	while (sheetQueue.length) {
		sheet = sheetQueue.shift()
		await scheduler.postTask(() => {parseStyleSheet(sheet)}, {priority: "background"})
	}
	setDefaultSheetPriority(0)
	// this only needs to run once, but
	// given this function does not run alot
// keep recent targets so updating doesn't 
	// it should be fine
	chrome.runtime.sendMessage({
		body: "remove css"
	})
	sheetIsParsing = false
}


function checkSheetFromElem(elem) {
	if (elem.tagName === "LINK" && elem.rel === "stylesheet") {
		if (elem.sheet) {
			sheetQueue.push(elem.sheet)
			checkSheetQueue()
		} else {
			elem.addEventListener("load", () => {
				sheetQueue.push(elem.sheet)
				checkSheetQueue()
			}, {once: true})
		}
	} else if (elem.tagName === "STYLE" && !elem.classList.value.includes("darkify-style")) {
		sheetQueue.push(elem.sheet)
		checkSheetQueue()
	}
}

// observing new style sheets is important because the script starts so early
// observing html element also helps with both not waiting for DOM and catching
// weirdly placed styles
const styleSheetObserver = new MutationObserver(mutationList => {
    for (const mutationRecord of mutationList) {
        if (mutationRecord.addedNodes.length == 0) continue;

        for (const node of mutationRecord.addedNodes) {
			for (const elem of [node, node?.querySelectorAll?.("*") ?? []].flat()) {
				checkSheetFromElem(elem)		
			}
		}
    }
})

styleSheetObserver.observe(document.documentElement, {subtree: true, childList: true})
// catches stylesheets added before observer
// uses DOM still because document.styleSheets might not be updated
for (const elem of document.documentElement.querySelectorAll("*")) {
	checkSheetFromElem(elem)	
}

function parseStyleDeclaration(dec) { // dec gotten from rule.style	
	for (const [jsProp, conf] of searchedProperties) {
		const cssValue = dec[jsProp]

		if (cssKeywords.has(cssValue)) continue
		const cacheContext = cache[jsProp]
		const cacheValue = cacheContext[cssValue] ?? parseColorSyntax(jsProp, cssValue)

		cacheContext[cssValue] = cacheValue

		let priority = dec.getPropertyPriority(conf.cssProperty)
		dec.setProperty(conf.cssProperty, cacheValue, priority)
	}
}

// recursively parse a style sheet
// async to allow await to keep sheets
// parsed in order
async function parseStyleSheet(sheet) {
	if (sheetsDone.has(sheet)) return
	sheetsDone.add(sheet)

	async function parseRules(cssRules) {
		for (const rule of cssRules) {
			if (rule?.cssRules?.length > 0) parseRules(rule.cssRules)
			if (!rule?.style?.length) continue
			parseStyleDeclaration(rule.style)
			// yield to main after every declaration to
			// keep page responsive
			await scheduler.yield()
			console.log("working")
		}
	}
	try {
		await parseRules(sheet.cssRules)
	} catch (e) {
		console.log(e, "CORS failure, attempting fetch")
		await fetch(sheet.href)
			.then(async r => {
				let css = await r.text()
				const tempSheet = new CSSStyleSheet()
				tempSheet.replaceSync(css)
				
				parseRules(tempSheet.cssRules)
				css = Array.from(tempSheet.cssRules)
					.map(rule => rule.cssText)
					.join("")
				
				const style = document.createElement("style")
				style.textContent = css
				style.classList.add("darkify-style")

				sheet.ownerNode.replaceWith(style)
				console.log("fetch success")
			})
			.catch(e => {
				console.warn(e, "failed fetch, sheet unmodified")
			})
	}
	console.log(0)
}

// image data scraping
/*
function testBiColor(element){
	const shadowCanv = document.createElement("canvas")
	shadowCanv.width = element.clientWidth
	shadowCanv.height = element.clientHeight
	const ctx = shadowCanv.getContext("2d")
	const img = new Image()

	img.onload = () => {
		try {
			ctx.drawImage(img, 0, 0)
			const pixels = ctx.getImageData(0, 0, shadowCanv.width, shadowCanv.height).data
			console.log(element, pixels)
		} catch (e) {}
	}

	const bi = window.getComputedStyle(element).backgroundImage
	const reg = /url\((['"])(.*?)(?<!\\)\1\)/gs
	const urlMatches = [...bi.matchAll(reg)].map(arr => arr[2])[0]
	console.log(element, urlMatches)
	img.src = urlMatches
}
*/

// observe new elements for inline styles
// keep map of elements and time changed to
// not get stuck in a loop
const elementCache = new WeakMap()
async function handleInline(elem) {
	const inlineStyleSheet = new CSSStyleSheet()
	const inlineStyle = elem.getAttribute("style")

	if (Date.now() - (elementCache.get(elem) ?? 0) < 500) return

	inlineStyleSheet.replaceSync(`* { ${inlineStyle} }`)
	await parseStyleSheet(inlineStyleSheet)

	const css = Array.from(inlineStyleSheet.cssRules)
								.map(rule => rule.cssText)
								.join("")
	const newInlineStyle = css.substring(4, css.length - 2)
	
	elementCache.set(elem, Date.now())
	elem.setAttribute("style", newInlineStyle)
}

const elementObserver = new MutationObserver(mutationList => {
    for (const mutationRecord of mutationList) {
		if (mutationRecord.attributeName) {
			handleInline(mutationRecord.target)
			continue
		}
        if (mutationRecord.addedNodes.length == 0) continue;

        for (const node of mutationRecord.addedNodes) {
            if (node.nodeType != Node.ELEMENT_NODE) continue;
            const elems = [node, ...node.querySelectorAll("*[style]")].flat()
			elems.forEach(handleInline)
        }
    }
});

elementObserver.observe(document.documentElement, {subtree: true, childList: true, attributes: true, attributeFilter: ["style"]});

// handle elements added before observer
[...document.documentElement.querySelectorAll("*[style]")].forEach(handleInline);

})();
