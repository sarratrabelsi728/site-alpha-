
import json
import re
from pathlib import Path
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from config import PRODUCT_URL, OUTPUT_FILE


HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; ProductCatalogResearch/1.0)"
}


def clean_text(value):
    return re.sub(r"\s+", " ", value or "").strip()


def get_field(page_text, label):
    pattern = (
        re.escape(label)
        + r"\s*:?\s*\|\s*([^|]+)"
    )
    match = re.search(pattern, page_text, re.IGNORECASE)
    return clean_text(match.group(1)) if match else ""


def get_section(soup, start_heading, end_heading):
    text = soup.get_text(" | ", strip=True)

    start = re.search(
        re.escape(start_heading), text, re.IGNORECASE
    )

    if not start:
        return ""

    content_start = start.end()
    remaining = text[content_start:]

    end = re.search(
        re.escape(end_heading), remaining, re.IGNORECASE
    )

    if end:
        remaining = remaining[:end.start()]

    return clean_text(remaining.strip(" |"))


def extract_product(url):
    print(f"Fetching: {url}")

    response = requests.get(
        url,
        headers=HEADERS,
        timeout=30
    )
    response.raise_for_status()

    soup = BeautifulSoup(response.text, "lxml")

    title = soup.find("h1")

    if not title:
        raise ValueError("Product title not found.")

    page_text = soup.get_text(" | ", strip=True)

    # Collect product images
    images = set()

    for img in soup.find_all("img"):
        src = img.get("src") or img.get("data-src")

        if src:
            images.add(urljoin(url, src))

    for link in soup.find_all("a", href=True):
        href = link["href"]

        if re.search(r"\.(jpg|jpeg|png|webp)(\?|$)", href, re.I):
            images.add(urljoin(url, href))

    # Collect documents and downloadable resources
    documents = []

    for link in soup.find_all("a", href=True):
        href = urljoin(url, link["href"])
        label = clean_text(link.get_text(" ", strip=True))

        if (
            ".pdf" in href.lower()
            or any(word in label.lower() for word in [
                "data sheet", "manual", "catalogue",
                "declaration", "certificate", "download"
            ])
        ):
            documents.append({
                "name": label,
                "url": href
            })

    product = {
        "ref": get_field(page_text, "Product Code"),
        "nom": clean_text(title.get_text()),
        "categorie": "",
        "prix": 0,
        "stock": 0,
        "seuil": 5,
        "ean": get_field(page_text, "EAN"),
        "unite": get_field(page_text, "Unit of sale"),
        "type": get_field(page_text, "Type"),
        "classe": get_field(page_text, "Class"),
        "cnd": get_field(page_text, "CND"),
        "gmdn": get_field(page_text, "GMDN"),
        "rdm": get_field(page_text, "RDM (NSIS)"),
        "description": get_section(
            soup, "Description", "Technical Specifications"
        ),
        "specs": get_section(
            soup, "Technical Specifications", "Standard accessories"
        ),
        "accessoires": get_section(
            soup, "Standard accessories", "In the same family"
        ),
        "photo": next(iter(images), ""),
        "galerie": list(images),
        "documents": documents,
        "source_url": url
    }

    return product


def main():
    product = extract_product(PRODUCT_URL)

    output_path = Path(__file__).parent / OUTPUT_FILE
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w", encoding="utf-8") as file:
        json.dump([product], file, ensure_ascii=False, indent=2)

    print("\nExtraction completed!")
    print("Product:", product["nom"])
    print("Reference:", product["ref"])
    print("EAN:", product["ean"])
    print("Images:", len(product["galerie"]))
    print("Documents:", len(product["documents"]))
    print("Output:", output_path.resolve())


if __name__ == "__main__":
    main()
