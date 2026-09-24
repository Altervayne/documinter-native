{
  "id": "doc-rich",
  "meta": {
    "title": "Guide de terrain été",
    "fields": [
      {
        "id": "f1",
        "label": "Auteur",
        "value": "Renée",
        "position": "below",
        "color": "accent"
      }
    ]
  },
  "sections": [
    {
      "id": "00000000-0000-4000-8000-000000000001",
      "title": "Main Section",
      "collapsed": false,
      "blocks": [
        {
          "id": "para-rich",
          "type": "p",
          "richText": [
            {
              "text": "plain "
            },
            {
              "text": "bold",
              "bold": true
            },
            {
              "text": " "
            },
            {
              "text": "italic",
              "italic": true
            },
            {
              "text": " "
            },
            {
              "text": "underline",
              "underline": true
            },
            {
              "text": " "
            },
            {
              "text": "strike",
              "strikethrough": true
            },
            {
              "text": " "
            },
            {
              "text": "link",
              "link": "https://example.com/page"
            },
            {
              "text": " "
            },
            {
              "text": "colored",
              "color": "#ff0000"
            },
            {
              "text": " "
            },
            {
              "text": "highlighted",
              "highlight": "#ffff00"
            }
          ]
        },
        {
          "id": "heading-three",
          "type": "h3",
          "richText": [
            {
              "text": "Heading three"
            }
          ],
          "handle": "heading-three"
        },
        {
          "id": "heading-four",
          "type": "h4",
          "richText": [
            {
              "text": "Heading four"
            }
          ]
        },
        {
          "id": "callout-info",
          "type": "callout",
          "style": "info",
          "richText": [
            {
              "text": "info note"
            }
          ]
        },
        {
          "id": "callout-valid",
          "type": "callout",
          "style": "valid",
          "richText": [
            {
              "text": "valid note"
            }
          ]
        },
        {
          "id": "callout-warning",
          "type": "callout",
          "style": "warning",
          "richText": [
            {
              "text": "warning note"
            }
          ]
        },
        {
          "id": "callout-danger",
          "type": "callout",
          "style": "danger",
          "richText": [
            {
              "text": "danger note"
            }
          ]
        },
        {
          "id": "code-windev",
          "type": "code",
          "lang": "windev",
          "code": "Trace(\"windev\")"
        },
        {
          "id": "code-js",
          "type": "code",
          "lang": "js",
          "code": "console.log(\"js\")"
        },
        {
          "id": "code-sql",
          "type": "code",
          "lang": "sql",
          "code": "SELECT 1"
        },
        {
          "id": "code-python",
          "type": "code",
          "lang": "python",
          "code": "print(\"python\")"
        },
        {
          "id": "code-c",
          "type": "code",
          "lang": "c",
          "code": "int main(void) { return 0; }"
        },
        {
          "id": "code-html",
          "type": "code",
          "lang": "html",
          "code": "<p>html</p>"
        },
        {
          "id": "code-css",
          "type": "code",
          "lang": "css",
          "code": "body { margin: 0; }"
        },
        {
          "id": "code-plain",
          "type": "code",
          "lang": "plain",
          "code": "plain text"
        },
        {
          "id": "math-block",
          "type": "math",
          "latex": "\\int_0^\\infty e^{-x^2}\\,dx = \\tfrac{\\sqrt{\\pi}}{2}"
        },
        {
          "id": "list-block",
          "type": "list",
          "items": [
            {
              "id": "list-one",
              "richText": [
                {
                  "text": "one"
                }
              ],
              "children": [
                {
                  "id": "list-one-a",
                  "richText": [
                    {
                      "text": "one-a"
                    }
                  ],
                  "children": [
                    {
                      "id": "list-one-a-i",
                      "richText": [
                        {
                          "text": "one-a-i"
                        }
                      ],
                      "children": []
                    }
                  ]
                }
              ]
            },
            {
              "id": "list-two",
              "richText": [
                {
                  "text": "two"
                }
              ],
              "children": []
            }
          ]
        },
        {
          "id": "checklist-block",
          "type": "checklist",
          "items": [
            {
              "id": "check-done",
              "richText": [
                {
                  "text": "done"
                }
              ],
              "checked": true,
              "children": [
                {
                  "id": "check-sub-open",
                  "richText": [
                    {
                      "text": "sub open"
                    }
                  ],
                  "checked": false,
                  "children": []
                }
              ]
            },
            {
              "id": "check-open",
              "richText": [
                {
                  "text": "open"
                }
              ],
              "checked": false,
              "children": []
            }
          ]
        },
        {
          "id": "table-block",
          "type": "table",
          "richHeaders": [
            [
              {
                "text": "Column A"
              }
            ],
            [
              {
                "text": "Column B"
              }
            ]
          ],
          "richRows": [
            [
              [
                {
                  "text": "a1"
                }
              ],
              [
                {
                  "text": "b1",
                  "bold": true
                }
              ]
            ],
            [
              [
                {
                  "text": "a2"
                }
              ],
              [
                {
                  "text": "b2"
                }
              ]
            ]
          ]
        },
        {
          "id": "image-block",
          "type": "image",
          "src": "https://example.com/picture.png",
          "alt": "Example picture",
          "caption": "A caption",
          "align": "left",
          "imageHeight": 200
        },
        {
          "id": "para-anchored",
          "type": "p",
          "richText": [
            {
              "text": "Anchored paragraph"
            }
          ],
          "handle": "anchored-para"
        },
        {
          "id": "container-quarter",
          "type": "container",
          "ratio": 0.25,
          "left": [
            {
              "id": "container-quarter-left",
              "type": "p",
              "richText": [
                {
                  "text": "container left one"
                }
              ]
            }
          ],
          "right": [
            {
              "id": "container-quarter-right",
              "type": "p",
              "richText": [
                {
                  "text": "container right one"
                }
              ]
            }
          ]
        },
        {
          "id": "container-half",
          "type": "container",
          "ratio": 0.5,
          "left": [
            {
              "id": "container-half-left",
              "type": "p",
              "richText": [
                {
                  "text": "container left two"
                }
              ]
            }
          ],
          "right": [
            {
              "id": "container-half-right",
              "type": "p",
              "richText": [
                {
                  "text": "container right two"
                }
              ]
            }
          ]
        },
        {
          "id": "rule",
          "type": "hr"
        }
      ]
    }
  ],
  "docTheme": "dark",
  "docAccent": "#abcdef",
  "presentation": {
    "watermark": {
      "src": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==",
      "opacity": 0.2,
      "fit": "cover",
      "tile": false,
      "position": "center",
      "rotation": 0,
      "tileSize": 200,
      "spacingX": 0,
      "spacingY": 0,
      "aspectRatio": 1,
      "offsetX": 0,
      "offsetY": 0
    }
  },
  "format": {
    "kind": "a4-portrait",
    "margins": {
      "top": 15,
      "right": 18,
      "bottom": 22,
      "left": 25
    },
    "pages": [
      {
        "id": "p1",
        "after": {
          "sectionId": "00000000-0000-4000-8000-000000000001",
          "blockId": "para-rich"
        }
      }
    ]
  },
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-02T00:00:00.000Z",
  "lastOpenedAt": "2026-01-03T00:00:00.000Z",
  "schemaVersion": 4
}