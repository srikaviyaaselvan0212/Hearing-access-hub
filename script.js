
const $ = id => document.getElementById(id);

let history = [];
let recognition;
let listening = false;
let finalText = "";
let audioContext;
let audioStream;
let analyser;
let animationId;
let soundActive = false;
let voices = [];
let speechId = 0;

try {
    history = JSON.parse(
        localStorage.getItem("hearingHistory") || "[]"
    );

    if (!Array.isArray(history)) history = [];
} catch (error) {
    history = [];
}

function saveHistory() {
    try {
        localStorage.setItem(
            "hearingHistory",
            JSON.stringify(history)
        );
    } catch (error) {
        console.log("Local storage unavailable");
    }

    renderHistory();
}

function renderHistory() {
    $("historyList").innerHTML = "";

    history.forEach(item => {
        const li = document.createElement("li");
        li.textContent = item;
        $("historyList").appendChild(li);
    });

    $("captionCount").textContent = history.length;
}

function addHistory(text, type) {
    const time = new Date().toLocaleTimeString();

    history.push(`[${time}] ${type}: ${text}`);

    if (history.length > 500) {
        history.shift();
    }

    saveHistory();
}

renderHistory();

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

if (SpeechRecognition) {

    recognition = new SpeechRecognition();

    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
        $("micStatus").textContent = "Listening";
        $("startBtn").disabled = true;
        $("avatarStatus").textContent = "Listening";
        $("avatarMessage").textContent = "Listening to speech...";
    };

    recognition.onresult = event => {

        let interim = "";

        for (let i = event.resultIndex;
             i < event.results.length; i++) {

            const text = event.results[i][0].transcript;

            if (event.results[i].isFinal) {

                finalText += text + " ";

                addHistory(text.trim(), "Caption");

            } else {
                interim += text;
            }
        }

        $("captionBox").textContent =
            finalText + interim;
    };

    recognition.onerror = event => {

        $("micStatus").textContent =
            "Error: " + event.error;

        if (event.error === "not-allowed" ||
            event.error === "service-not-allowed") {
            listening = false;
        }
    };

    recognition.onend = () => {

        if (listening) {
            try {
                recognition.start();
                return;
            } catch (error) {
                listening = false;
            }
        }

        $("micStatus").textContent = "Offline";
        $("startBtn").disabled = false;
        $("avatarStatus").textContent = "Ready";
        $("avatarMessage").textContent = "Avatar is ready";
    };

} else {

    $("startBtn").disabled = true;

    $("captionBox").textContent =
        "Speech recognition is unavailable. Try Google Chrome.";
}

$("startBtn").onclick = () => {

    if (!recognition || listening) return;

    recognition.lang = $("language").value;

    listening = true;

    try {
        recognition.start();
    } catch (error) {
        listening = false;
        alert("Unable to start microphone.");
    }
};

$("stopBtn").onclick = () => {

    listening = false;

    if (recognition) recognition.stop();
};

$("clearBtn").onclick = () => {

    finalText = "";

    $("captionBox").textContent =
        "Your live captions will appear here...";
};

$("language").onchange = () => {

    if (listening) {
        listening = false;
        recognition.stop();
    }
};

function loadVoices() {

    if (!("speechSynthesis" in window)) return;

    voices = speechSynthesis.getVoices();

    $("voiceSelect").innerHTML =
        '<option value="">Default Voice</option>';

    voices.forEach((voice, index) => {

        const option = document.createElement("option");

        option.value = index;
        option.textContent =
            voice.name + " (" + voice.lang + ")";

        $("voiceSelect").appendChild(option);
    });
}

if ("speechSynthesis" in window) {

    loadVoices();

    speechSynthesis.onvoiceschanged = loadVoices;
}

function resetAvatar() {

    $("character").classList.remove("speaking");
    $("avatarStatus").textContent = "Ready";
    $("avatarMessage").textContent = "Avatar is ready";
}

function speakText(text) {

    text = text.trim();

    if (!text) {
        alert("Please type a message.");
        return;
    }

    if (!("speechSynthesis" in window)) {
        alert("Speech synthesis is not supported.");
        return;
    }

    const currentId = ++speechId;

    speechSynthesis.cancel();

    const speech = new SpeechSynthesisUtterance(text);

    const selected = $("voiceSelect").value;

    if (selected !== "" && voices[Number(selected)]) {
        speech.voice = voices[Number(selected)];
    }

    speech.lang = speech.voice
        ? speech.voice.lang
        : $("language").value;

    speech.rate = 0.9;
    speech.pitch = 1;

    speech.onstart = () => {

        if (currentId !== speechId) return;

        $("character").classList.add("speaking");
        $("avatarStatus").textContent = "Speaking";
        $("avatarMessage").textContent = text;

        addHistory(text, "Avatar");
    };

    speech.onend = speech.onerror = () => {

        if (currentId === speechId) {
            resetAvatar();
        }
    };

    speechSynthesis.speak(speech);
}

$("speakBtn").onclick = () => {
    speakText($("message").value);
};

$("stopSpeakBtn").onclick = () => {

    speechId++;

    if ("speechSynthesis" in window) {
        speechSynthesis.cancel();
    }

    resetAvatar();
};

document.querySelectorAll(".quick").forEach(button => {

    button.onclick = () => {

        const text = button.dataset.text;

        $("message").value = text;

        speakText(text);
    };
});

async function startSoundMonitoring() {

    if (soundActive) return;

    if (!navigator.mediaDevices) {
        alert("Open the project using localhost.");
        return;
    }

    try {

        $("soundStart").disabled = true;

        audioStream =
            await navigator.mediaDevices.getUserMedia({
                audio: true
            });

        const AudioContextClass =
            window.AudioContext ||
            window.webkitAudioContext;

        audioContext = new AudioContextClass();

        await audioContext.resume();

        const source =
            audioContext.createMediaStreamSource(audioStream);

        analyser = audioContext.createAnalyser();

        analyser.fftSize = 1024;

        source.connect(analyser);

        const data =
            new Uint8Array(analyser.fftSize);

        soundActive = true;

        let lastAlert = 0;

        $("alertBox").textContent =
            "Monitoring sound levels...";

        function monitor() {

            if (!soundActive) return;

            analyser.getByteTimeDomainData(data);

            let sum = 0;

            for (let i = 0; i < data.length; i++) {

                const value = (data[i] - 128) / 128;

                sum += value * value;
            }

            const volume = Math.sqrt(sum / data.length);

            $("meterFill").style.width =
                Math.min(volume * 300, 100) + "%";

            if (volume > 0.12) {

                $("alertBox").textContent =
                    "Warning: Loud sound detected!";

                $("alertBox").style.background =
                    "#ffd5d5";

                if (Date.now() - lastAlert > 5000) {

                    addHistory(
                        "Loud sound detected",
                        "Sound Alert"
                    );

                    lastAlert = Date.now();
                }

            } else {

                $("alertBox").textContent =
                    "Monitoring sound levels...";

                $("alertBox").style.background =
                    "#e5f3ff";
            }

            animationId =
                requestAnimationFrame(monitor);
        }

        monitor();

    } catch (error) {

        stopSoundMonitoring();

        $("alertBox").textContent =
            "Microphone permission denied or unavailable.";
    }
}

function stopSoundMonitoring() {

    soundActive = false;

    if (animationId) {
        cancelAnimationFrame(animationId);
    }

    if (audioStream) {

        audioStream.getTracks().forEach(track => {
            track.stop();
        });

        audioStream = null;
    }

    if (audioContext) {
        audioContext.close();
        audioContext = null;
    }

    $("meterFill").style.width = "0%";

    $("soundStart").disabled = false;

    $("alertBox").textContent =
        "Sound monitoring is inactive.";

    $("alertBox").style.background = "#e5f3ff";
}

$("soundStart").onclick = startSoundMonitoring;
$("soundStop").onclick = stopSoundMonitoring;

$("emergencyBtn").onclick = () => {

    $("emergencyBox").hidden = false;

    addHistory(
        "Emergency message displayed",
        "Emergency"
    );
};

$("dismissBtn").onclick = () => {
    $("emergencyBox").hidden = true;
};

$("themeBtn").onclick = () => {
    document.body.classList.toggle("dark");
};

$("fontSize").oninput = event => {

    $("captionBox").style.fontSize =
        event.target.value + "px";
};

$("captionColor").oninput = event => {

    $("captionBox").style.color =
        event.target.value;
};

$("contrast").onchange = event => {

    document.body.classList.toggle(
        "high-contrast",
        event.target.checked
    );

    if (event.target.checked) {

        $("captionBox").style.background = "black";
        $("captionBox").style.color = "yellow";

    } else {

        $("captionBox").style.background = "#e6f1ff";
        $("captionBox").style.color =
            $("captionColor").value;
    }
};

$("downloadBtn").onclick = () => {

    if (!history.length) {
        alert("No conversation history available.");
        return;
    }

    const blob = new Blob(
        [history.join("\n\n")],
        { type: "text/plain" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = "Hearing_Access_Transcript.txt";

    document.body.appendChild(link);

    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$("deleteHistory").onclick = () => {

    if (confirm("Clear all conversation history?")) {

        history = [];

        saveHistory();
    }
};

window.addEventListener("beforeunload", () => {

    listening = false;

    if (recognition) recognition.stop();

    stopSoundMonitoring();

    if ("speechSynthesis" in window) {
        speechSynthesis.cancel();
    }
});
