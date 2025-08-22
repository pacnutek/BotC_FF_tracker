// This file contains the content script for the Firefox plugin.
// It monitors the opened page and interacts with local storage.

const monitoredUrl = "https://example.com"; // Replace with the URL you want to monitor

// Function to check the current URL and perform actions
function checkUrlAndAct() {
    if (window.location.href === monitoredUrl) {
        // Example action: Write data to local storage
        localStorage.setItem("myData", "Some data related to the monitored URL");
        
        // Example action: Read data from local storage
        const data = localStorage.getItem("myData");
        console.log("Data from local storage:", data);
        
        // Additional actions can be added here
    }
}

// Run the check when the content script is loaded
checkUrlAndAct();

browser.runtime.onMessage.addListener((message) => {
  if (message.action === "exportReminders") {
    // Export nominationsByDay from storage
    browser.storage.local.get("nominationsByDay").then(result => {
      const nominationsByDay = result.nominationsByDay || {};
      let output = "";
      for (const day in nominationsByDay) {
        output += `${day}:\n` + nominationsByDay[day].map(e => "  " + e).join('\n') + '\n\n';
      }
      const blob = new Blob([output || "No nominations recorded."], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = "reminders.txt";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }
});

function getPointedTokens() {
  // Get all arrows
  const arrows = document.querySelectorAll('.clock .arrows span');
  // Get all tokens (players)
  const tokens = Array.from(document.querySelectorAll('ul.circle[class*="size-"] > li'));
  // Or, more generally:
  // const tokens = Array.from(document.querySelectorAll('ul.circle[class*="size-"] > li'));
  const tokenCount = tokens.length;
  const results = [];

  arrows.forEach(arrow => {
    // Get rotation angle from style
    const style = arrow.getAttribute('style');
    const match = style && style.match(/rotate\(([\d.]+)deg\)/);
    if (!match) return;
    const angle = parseFloat(match[1]);

    // Calculate which token is pointed to
    // 360 degrees / tokenCount = degrees per token
    const degreesPerToken = 360 / tokenCount;
    const tokenIndex = Math.round((angle % 360) / degreesPerToken) % tokenCount;
    const token = tokens[tokenIndex];

    results.push({
      arrowClass: arrow.className,
      angle,
      tokenIndex,
      tokenText: token ? token.textContent.trim() : null,
      tokenHtml: token ? token.outerHTML : null
    });
  });

  return results;
}

// Example usage:
console.log(getPointedTokens());

function getTokenName(token) {
  // Find the <span> containing the name inside the token
  if (!token) return "Unknown";
  const nameSpan = token.querySelector('span');
  return nameSpan ? nameSpan.textContent.trim() : "Unknown";
}

function getCurrentDay() {
  // Find the element with data-tooltip starting with "Character distribution"
  const el = Array.from(document.querySelectorAll('[data-tooltip]'))
    .find(e => e.getAttribute('data-tooltip').startsWith('Character distribution'));
  if (!el) return "Unknown Day";
  // Example text: " Day 4 since 10:54"
  const match = el.textContent.match(/Day\s+(\d+)/i);
  return match ? `Day ${match[1]}` : "Unknown Day";
}

async function saveNomination(nominatorToken, nomineeToken) {
  const nominator = getTokenName(nominatorToken);
  const nominee = getTokenName(nomineeToken);
  const day = getCurrentDay();
  console.log("Saving nomination:", nominator, nominee, day);

  let nominationsByDay = (await browser.storage.local.get("nominationsByDay")).nominationsByDay || {};
  if (!nominationsByDay[day]) nominationsByDay[day] = [];
  const entry = `[${day}]: [${nominator}] == NOMINATED ==> [${nominee}]`;
  nominationsByDay[day].push(entry);
  await browser.storage.local.set({ nominationsByDay });
}

async function saveNominationByArrows() {
  const arrows = document.querySelectorAll('.clock .arrows span');
  if (arrows.length < 2) return;

  let nominatorArrow, nomineeArrow;
  nominatorArrow = Array.from(arrows).find(a => a.className.includes('nominator')) || arrows[0];
  nomineeArrow = Array.from(arrows).find(a => a.className.includes('nominee')) || arrows[1];

  const tokens = Array.from(document.querySelectorAll('ul.circle[class*="size-"] > li'));
  const tokenCount = tokens.length;

  function getTokenIndex(arrow) {
    const style = arrow.getAttribute('style');
    const match = style && style.match(/rotate\(([\d.]+)deg\)/);
    if (!match) return null;
    const angle = parseFloat(match[1]);
    const degreesPerToken = 360 / tokenCount;
    return Math.round((angle % 360) / degreesPerToken) % tokenCount;
  }

  const nominatorIndex = getTokenIndex(nominatorArrow);
  const nomineeIndex = getTokenIndex(nomineeArrow);

  //console.log("Arrows:", arrows.length, "Tokens:", tokens.length);
  //console.log("Nominator index:", nominatorIndex, "Nominee index:", nomineeIndex);

  if (nominatorIndex == null || nomineeIndex == null) return;

  const nominatorToken = tokens[nominatorIndex];
  const nomineeToken = tokens[nomineeIndex];

  const nominationKey = `${nominatorIndex}->${nomineeIndex}:${getCurrentDay()}`;
  if (seenNominationKeys.has(nominationKey)) return;
  seenNominationKeys.add(nominationKey);

  if (nominatorToken && nomineeToken) {
    await saveNomination(nominatorToken, nomineeToken);
  } else {
    console.warn("Nominator or nominee token not found:", nominatorToken, nomineeToken);
  }
}

// MutationObserver to watch for new arrows
function setupArrowObserver() {
  //const clockArrowsContainer = document.querySelector('.clock .arrows');
  const clockArrowsContainer = document.querySelector('.circle');
  if (clockArrowsContainer) {
    const observer = new MutationObserver(() => {
      //console.log("Mutation observed");
      saveNominationByArrows();
    });
    observer.observe(clockArrowsContainer, { 
      childList: true, 
      subtree: true,
      attributes: true, // <-- Add this line
      attributeFilter: ['style', 'class'] // <-- Optionally, only watch style/class changes
    });
    //console.log("Arrow observer set up.");
  } else {
    setTimeout(setupArrowObserver, 1000);
    console.log("clockArrowsContainer is false?");
  }
}
setupArrowObserver();

// ShroudObserver to watch for new deaths
function setupShroudObserver() {
  //const clockArrowsContainer = document.querySelector('.clock .arrows');
  const clockCircleContainer = document.querySelector('.circle');
  console.log("Death mutation observer start");
  if (clockCircleContainer) {
    const observer = new MutationObserver(() => {
      console.log("Death mutation observed");
       if (
        mutation.type === "attributes" &&
        mutation.attributeName === "dead" &&
        mutation.target.classList.contains("player")
      ) {
        // Only trigger if the dead attribute was just added
        const wasDead = mutation.oldValue !== null; // oldValue is null unless tracking attributes
        const nowDead = mutation.target.hasAttribute("dead");

        if (!wasDead && nowDead) {
          const stack = mutation.target.closest(".stack-reminders");
          if (stack) {
            const span = stack.querySelector(".nameplate span");
            if (span) {
              const name = span.textContent.trim();
              console.log("Player just died:", name);
              // Optional: Save to localStorage
              console.log("Death mutation observed");
              //saveDeaths(name);
              const saved = JSON.parse(browser.storage.local.get("deathsByDay") || "[]");
              if (!saved.includes(name)) {
                saved.push(name);
                browser.storage.local.set("deathsByDay", JSON.stringify(saved));
              } 
            }
          }
        }
      }
    });
    observer.observe(clockCircleContainer, { 
      childList: true, 
      subtree: true,
      attributes: true, // <-- Add this line
      attributeFilter: ['dead'] // <-- Optionally, only watch style/class changes
    });
    //console.log("Arrow observer set up.");
  } else {
    setTimeout(setupArrowObserver, 1000);
    console.log("clockCircleContainer is false?");
  }
}
//setupShroudObserver();

function setupDeadClassObserver() {
  const observer = new MutationObserver((mutations) => {
    mutations.forEach(mutation => {
      if (
        mutation.type === "attributes" &&
        mutation.attributeName === "class" &&
        mutation.target.classList.contains("player")
      ) {
        const wasDead = mutation.oldValue?.includes("dead");
        const nowDead = mutation.target.classList.contains("dead");

        if (!wasDead && nowDead) {
          const stack = mutation.target.closest(".stack-reminders");
          if (stack) {
            const span = stack.querySelector(".nameplate span");
            if (span) {
              const name = span.textContent.trim();
              console.log("Player just died (DeadClassObserver):", name);

              // Save to localStorage
              //const saved = JSON.parse(browser.storage.local.get("deathsByDay") || "[]");
             // console.log("Checking if saved: ", JSON.stringify(saved));
              //if (!saved.includes(name)) {
              //  saved.push(name);
              //  browser.storage.local.set("deathsByDay", JSON.stringify(saved));
              //  console.log("Death mutation saved");
               saveDeaths(name);
               //console.log(JSON.stringify(saved));
              //}
            }
          }
        }
      }
    });
  });

  observer.observe(document.body, {
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ["class"],
    subtree: true
  });

  console.log("Dead class observer set up.");
}

setupDeadClassObserver();



async function saveDeaths(deathToken) {
  console.log("Getting Token name!");
  //const nominator = getTokenName(deathToken);
  //const nominee = getTokenName(nomineeToken);
  console.log("Getting Death Day!");
  const day = getCurrentDay();
  console.log("Saving death:", deathToken, day);

  let deathsByDay = (await browser.storage.local.get("deathsByDay")).deathsByDay || {};
  if (!deathsByDay[day]) deathsByDay[day] = [];
  const entry = `[${day}]: [${deathToken}] - died on Day: [${day}]`;
  deathsByDay[day].push(entry);
  await browser.storage.local.set({ deathsByDay });
}

/* function setupNameObserver() {
  const observer = new MutationObserver((mutations) => {
    mutations.forEach(mutation => {
      if (
        mutation.type === "characterData" || // text node change
        (mutation.type === "childList" && mutation.target.classList?.contains("name"))
      ) {
        const nameEl =
          mutation.target.nodeType === Node.TEXT_NODE
            ? mutation.target.parentElement
            : mutation.target;

        if (nameEl?.classList.contains("name")) {
          const oldText = mutation.oldValue?.trim();
          const newText = nameEl.textContent.trim();

          if (oldText === "player" && newText === "player dead") {
            console.log("Player died:", newText, "in", nameEl.closest(".stack-reminders"));
            saveDeaths(nameEl);
          }
        }
        //saveDeaths(nameEl);
        console.log("Name Observer tries to save.");
        
      }
    });
  });
  // Observe the whole document for .name changes
  observer.observe(document.body, {
    characterData: true,      // watch text changes
    characterDataOldValue: true,
    subtree: true,
    childList: true,
    attributeOldValue: true,
    attributes: true, 
    attributeFilter: ['dead']
  });
  console.log("Shroud observer set up.");
}
setupNameObserver(); */



// Observe changes to the day element
function setupDayObserver() {
  const dayElement = Array.from(document.querySelectorAll('[data-tooltip]'))
    .find(e => e.getAttribute('data-tooltip').startsWith('Character distribution'));
  if (dayElement) {
    const observer = new MutationObserver(() => {
      const newDay = getCurrentDay();
      if (newDay !== lastDay) {
        console.log("Day changed from", lastDay, "to", newDay, "- clearing seenNominationKeys.");
        seenNominationKeys.clear();
        lastDay = newDay;
        // Force check for nomination on new day
        saveNominationByArrows();
      }
    });
    observer.observe(dayElement, { childList: true, characterData: true, subtree: true });
    console.log("Day observer set up.");
  } else {
    setTimeout(setupDayObserver, 1000);
  }
}
setupDayObserver();

// Function to display nominations (e.g., in a popup or console)
async function displayNominations() {
  const result = await browser.storage.local.get("nominations");
  const nominations = result.nominations || [];
  // Example: log to console
  console.log("Stored Nominations:");
  nominations.forEach(entry => console.log(entry));

  // Example: show in an alert (for quick testing)
  alert(nominations.join('\n'));
}

// To display nominations grouped by day:
async function displayNominationsByDay() {
  const result = await browser.storage.local.get("nominationsByDay");
  const nominationsByDay = result.nominationsByDay || {};
  let output = "";
  for (const day in nominationsByDay) {
    output += `${day}:\n` + nominationsByDay[day].map(e => "  " + e).join('\n') + '\n\n';
  }
  alert(output || "No nominations recorded.");
}

// To display nominations grouped by day:
async function displayDeathsByDay() {
  const result = await browser.storage.local.get("deathsByDay");
  const deathsByDay = result.deathsByDay || {};
  let output = "";
  for (const day in deathsByDay) {
    output += `${day}:\n` + deathsByDay[day].map(e => "  " + e).join('\n') + '\n\n';
  }
  alert(output || "No deaths recorded.");
}

// You can call displayNominations() from a popup button or message
// Example: listen for a message from popup.js
browser.runtime.onMessage.addListener((message) => {
  if (message.action === "showNominations") {
    displayNominations();
  }
  if (message.action === "showNominationsByDay") {
    displayNominationsByDay();
  }
  if (message.action === "showDeathsByDay") {
    displayDeathsByDay();
  }
  if (message.action === "purgeNominations") {
    purgeNominations();
    console.log("Purging nominationsByDay from storage...");

  }
});

// Function to purge all nomination data
async function purgeNominations() {
  console.log("Purging nomination data from storage...");
  await browser.storage.local.remove("nominationsByDay");
  const result = await browser.storage.local.get("nominationsByDay");
  if (!result.nominationsByDay) {
    console.log("nominationsByDay successfully purged.");
    alert("All nomination data has been purged.");
  } else {
    console.warn("Data still present after purge:", result.nominationsByDay);
    alert("Purge failed or data still present.");
  }
  console.log("Purging death data from storage...");
  await browser.storage.local.remove("deathsByDay");
  const result2 = await browser.storage.local.get("deathsByDay");
  if (!result2.deathsByDay) {
    console.log("deathsByDay successfully purged.");
    alert("All death data has been purged.");
  } else {
    console.warn("Death data still present after purge:", result2.deathsByDay);
    alert("Purge failed or data still present.");
  }

}

let lastNominationKey = null;
//let lastDay = null;
let lastDay = "Day 1";
let seenNominationKeys = new Set();