import fs from "node:fs";
import path from "node:path";

const API_KEY = process.env.GEMINI_API_KEY || "";
const MODEL = "gemini-3.8-flash";

const historyPath = path.resolve("data/listening_history.json");
const outputPath = path.resolve("data/hr_zone_playlists.json");

// 1. Load listening history (supports array of strings or { title, artist } objects)
let rawHistory = [];
if (fs.existsSync(historyPath)) {
  rawHistory = JSON.parse(fs.readFileSync(historyPath, "utf8"));
}

const formattedHistory = rawHistory.map((item) =>
  typeof item === "string" ? item : `${item.title} - ${item.artist}`
);

let zoneMap = null;
let source = "local";

// 2. Optional Gemini API Batch Call (1 request total)
if (API_KEY.trim().length > 0 && formattedHistory.length > 0) {
  const prompt = `You are an adaptive workout DJ. Categorize and expand the user's listening history into 3 distinct workout playlists (10 songs each) matching their musical taste:
1. "Warmup": 90-110 BPM, smooth groove, gradual energy build.
2. "Zone 2": 120-135 BPM, steady rhythmic cadence, upbeat flow state.
3. "Peak": 145-175 BPM, high-energy driving beats, intense momentum.

User Listening History:
${formattedHistory.slice(0, 60).join("\n")}

Return exact song titles and artist names searchable on Apple Music.`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": API_KEY.trim(),
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                Warmup: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      title: { type: "STRING" },
                      artist: { type: "STRING" },
                    },
                    required: ["title", "artist"],
                  },
                },
                "Zone 2": {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      title: { type: "STRING" },
                      artist: { type: "STRING" },
                    },
                    required: ["title", "artist"],
                  },
                },
                Peak: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      title: { type: "STRING" },
                      artist: { type: "STRING" },
                    },
                    required: ["title", "artist"],
                  },
                },
              },
              required: ["Warmup", "Zone 2", "Peak"],
            },
          },
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        zoneMap = JSON.parse(text);
        source = "gemini";
      }
    }
  } catch (err) {
    console.warn("Gemini API call failed, falling back to local sort:", err.message);
  }
}

// 3. Local Fallback (runs if GEMINI_API_KEY is omitted or rate-limited)
if (!zoneMap) {
  const normalized = formattedHistory.map((line) => {
    const [title, ...rest] = line.split(" - ");
    return { title: title.trim(), artist: rest.join(" - ").trim() };
  });

  zoneMap = {
    Warmup: normalized.slice(0, 10),
    "Zone 2": normalized.slice(10, 20),
    Peak: normalized.slice(20, 30),
  };
}

// 4. Write output JSON for iOS Shortcut consumption
const payload = {
  updatedAt: new Date().toISOString(),
  source,
  playlists: zoneMap,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(payload, null, 2));
console.log(`Generated ${outputPath} via ${source}`);
