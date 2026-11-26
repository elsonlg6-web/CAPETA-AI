
VOICE_CONFIG = {
    "provider": "gemini",
    "male": {
        "name": "Kore",
        "gender": "male"
    },
    "female": {
        "name": "Aoede",
        "gender": "female"
    },
    "default": "Kore",
    "language": "multilingual"
}

def get_voice_config(gender="male"):
    if gender.lower() == "female":
        return VOICE_CONFIG["female"]

    return VOICE_CONFIG["male"]

def get_available_voices():
    return {
        "male": VOICE_CONFIG["male"],
        "female": VOICE_CONFIG["female"]
    }
