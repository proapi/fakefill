const POLISH = {
    'state-on': "Rozszerzenie Fakefill jest włączone. Możesz je wyłączyć w Ustawieniach Safari, w sekcji Rozszerzenia.",
    'state-off': "Rozszerzenie Fakefill jest wyłączone. Możesz je włączyć w Ustawieniach Safari, w sekcji Rozszerzenia.",
    'state-unknown': "Rozszerzenie Fakefill możesz włączyć w Ustawieniach Safari, w sekcji Rozszerzenia.",
    'open-preferences': "Zakończ i otwórz Ustawienia Safari…",
};

function show(enabled, useSettingsInsteadOfPreferences) {
    if (useSettingsInsteadOfPreferences) {
        document.getElementsByClassName('state-on')[0].innerText = "Fakefill’s extension is currently on. You can turn it off in the Extensions section of Safari Settings.";
        document.getElementsByClassName('state-off')[0].innerText = "Fakefill’s extension is currently off. You can turn it on in the Extensions section of Safari Settings.";
        document.getElementsByClassName('state-unknown')[0].innerText = "You can turn on Fakefill’s extension in the Extensions section of Safari Settings.";
        document.getElementsByClassName('open-preferences')[0].innerText = "Quit and Open Safari Settings…";
    }

    if (/^pl\b/i.test(navigator.language)) {
        document.documentElement.lang = "pl";
        for (const [name, text] of Object.entries(POLISH))
            document.getElementsByClassName(name)[0].innerText = text;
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
