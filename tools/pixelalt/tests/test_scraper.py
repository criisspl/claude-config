from pixelalt.scraper import extract_images

HTML = """
<img src="/a.png" alt="One">
<img src="b.png">
<img src="/a.png" alt="Duplicate">
<img src="data:image/png;base64,AAAA" alt="inline">
<img src="https://cdn.test/c.png" alt="" role="presentation">
<img alt="no src">
"""


def test_extracts_absolute_urls_without_duplicates_or_data():
    images = extract_images(HTML, "https://example.test/dir/")
    assert [i.url for i in images] == [
        "https://example.test/a.png",
        "https://example.test/dir/b.png",
        "https://cdn.test/c.png",
    ]


def test_alt_and_decorative():
    a, b, c = extract_images(HTML, "https://example.test/dir/")
    assert a.alt == "One"
    assert b.alt is None
    assert c.alt == "" and c.decorative
