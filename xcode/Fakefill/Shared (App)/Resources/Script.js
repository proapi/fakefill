const POLISH = {
    'platform-ios': "Rozszerzenie Fakefill możesz włączyć w Ustawieniach, w sekcji rozszerzeń Safari.",
    'platform-mac state-on': "Rozszerzenie Fakefill jest włączone. Możesz je wyłączyć w Ustawieniach Safari, w sekcji Rozszerzenia.",
    'platform-mac state-off': "Rozszerzenie Fakefill jest wyłączone. Możesz je włączyć w Ustawieniach Safari, w sekcji Rozszerzenia.",
    'platform-mac state-unknown': "Rozszerzenie Fakefill możesz włączyć w Ustawieniach Safari, w sekcji Rozszerzenia.",
    'platform-mac open-preferences': "Zakończ i otwórz Ustawienia Safari…",
};

function show(platform, enabled, useSettingsInsteadOfPreferences) {
    document.body.classList.add(`platform-${platform}`);

    if (useSettingsInsteadOfPreferences) {
        document.getElementsByClassName('platform-mac state-on')[0].innerText = "Fakefill’s extension is currently on. You can turn it off in the Extensions section of Safari Settings.";
        document.getElementsByClassName('platform-mac state-off')[0].innerText = "Fakefill’s extension is currently off. You can turn it on in the Extensions section of Safari Settings.";
        document.getElementsByClassName('platform-mac state-unknown')[0].innerText = "You can turn on Fakefill’s extension in the Extensions section of Safari Settings.";
        document.getElementsByClassName('platform-mac open-preferences')[0].innerText = "Quit and Open Safari Settings…";
    }

    if (/^pl\b/i.test(navigator.language)) {
        document.documentElement.lang = "pl";
        for (const [classes, text] of Object.entries(POLISH))
            document.getElementsByClassName(classes)[0].innerText = text;
    }

    if (typeof enabled === "boolean") {
        document.body.classList.toggle(`state-on`, enabled);
        document.body.classList.toggle(`state-off`, !enabled);
    } else {
        document.body.classList.remove(`state-on`);
        document.body.classList.remove(`state-off`);
    }
}

function openPreferences() {
    webkit.messageHandlers.controller.postMessage("open-preferences");
}

document.querySelector("button.open-preferences").addEventListener("click", openPreferences);
