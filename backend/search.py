
import requests
from urllib.parse import quote

def search_web(query, limit=5):
    """
    Pesquisa informações na Internet usando DuckDuckGo.
    """

    try:
        url = "https://api.duckduckgo.com/"
        params = {
            "q": query,
            "format": "json",
            "no_html": 1,
            "skip_disambig": 1
        }

        response = requests.get(
            url,
            params=params,
            timeout=15,
            headers={"User-Agent": "CAPETA-AI/1.0"}
        )

        response.raise_for_status()
        data = response.json()

        resultados = []

        if data.get("AbstractText"):
            resultados.append({
                "title": data.get("Heading", "Resultado"),
                "description": data["AbstractText"],
                "url": data.get("AbstractURL", "")
            })

        for item in data.get("RelatedTopics", []):
            if isinstance(item, dict) and item.get("Text"):
                resultados.append({
                    "title": item["Text"],
                    "url": item.get("FirstURL", "")
                })

            if len(resultados) >= limit:
                break

        return resultados[:limit]

    except Exception as erro:
        return {"error": str(erro)}
