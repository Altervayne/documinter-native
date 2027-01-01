{
  "meta": {
    "title": "Tree invoice, items filter and row rule",
    "fields": []
  },
  "typst": {
    "version": 2,
    "styles": {
      "base": "plain",
      "text": {
        "lang": "en",
        "sizePt": 10
      }
    },
    "masters": [
      {
        "id": "tree-invoice",
        "name": "Invoice",
        "paper": "a4",
        "margins": {
          "top": 20,
          "right": 18,
          "bottom": 22,
          "left": 18
        },
        "items": []
      }
    ],
    "flow": [
      {
        "kind": "title",
        "id": "title",
        "richText": [
          {
            "text": "Invoice "
          },
          {
            "text": "￼",
            "field": "invoice.number"
          }
        ]
      },
      {
        "kind": "block",
        "id": "customer",
        "type": "p",
        "richText": [
          {
            "text": "￼",
            "field": "customer.name"
          },
          {
            "text": ", "
          },
          {
            "text": "￼",
            "field": "customer.address"
          }
        ]
      },
      {
        "kind": "block",
        "id": "dates",
        "type": "p",
        "richText": [
          {
            "text": "Issued "
          },
          {
            "text": "￼",
            "field": "invoice.issued"
          },
          {
            "text": ", due "
          },
          {
            "text": "￼",
            "field": "invoice.due"
          }
        ]
      },
      {
        "kind": "block",
        "id": "invoice-lines",
        "type": "table",
        "richHeaders": [
          [
            {
              "text": "No."
            }
          ],
          [
            {
              "text": "Description"
            }
          ],
          [
            {
              "text": "Qty"
            }
          ],
          [
            {
              "text": "Total"
            }
          ]
        ],
        "richRows": [
          [
            [
              {
                "text": "￼",
                "field": "lines[].#outline"
              }
            ],
            [
              {
                "text": "￼",
                "field": "lines[].label"
              }
            ],
            [
              {
                "text": "￼",
                "field": "lines[].qty"
              }
            ],
            [
              {
                "text": "￼",
                "field": "lines[].total"
              }
            ]
          ]
        ],
        "columnAlign": [
          "left",
          "left",
          "right",
          "right"
        ],
        "columnWidths": [
          {
            "kind": "auto"
          },
          {
            "kind": "fr",
            "value": 1
          },
          {
            "kind": "auto"
          },
          {
            "kind": "auto"
          }
        ],
        "rowBindings": [
          {
            "row": 0,
            "repeat": "lines",
            "rules": {
              "visibility": {
                "name": "bills-nothing",
                "mode": "hideWhen",
                "condition": {
                  "join": "all",
                  "terms": [
                    {
                      "path": "lines[].total",
                      "operator": "equals",
                      "operand": {
                        "value": 0
                      }
                    }
                  ]
                }
              },
              "styles": [
                {
                  "name": "top-level",
                  "condition": {
                    "join": "all",
                    "terms": [
                      {
                        "path": "lines[].#level",
                        "operator": "equals",
                        "operand": {
                          "value": 1
                        }
                      }
                    ]
                  },
                  "effects": {
                    "bold": true
                  }
                }
              ]
            },
            "filter": {
              "name": "billed-lines",
              "mode": "showWhen",
              "condition": {
                "join": "all",
                "terms": [
                  {
                    "path": "lines[].billed",
                    "operator": "isTrue"
                  }
                ]
              }
            },
            "nested": "lines[].sub_lines"
          }
        ]
      },
      {
        "kind": "block",
        "id": "large-orders-heading",
        "type": "h3",
        "richText": [
          {
            "text": "Large orders"
          }
        ]
      },
      {
        "kind": "block",
        "id": "large-orders",
        "type": "table",
        "richHeaders": [
          [
            {
              "text": "#"
            }
          ],
          [
            {
              "text": "Description"
            }
          ],
          [
            {
              "text": "Total"
            }
          ]
        ],
        "richRows": [
          [
            [
              {
                "text": "￼",
                "field": "lines[].#"
              }
            ],
            [
              {
                "text": "￼",
                "field": "lines[].label"
              }
            ],
            [
              {
                "text": "￼",
                "field": "lines[].total"
              }
            ]
          ]
        ],
        "rowBindings": [
          {
            "row": 0,
            "repeat": "lines",
            "rules": {
              "visibility": {
                "name": "over-a-thousand",
                "mode": "hideWhen",
                "condition": {
                  "join": "all",
                  "terms": [
                    {
                      "path": "lines[].total",
                      "operator": "greater",
                      "operand": {
                        "value": 1000
                      }
                    }
                  ]
                }
              }
            },
            "filter": {
              "name": "large-orders",
              "mode": "showWhen",
              "condition": {
                "join": "all",
                "terms": [
                  {
                    "path": "lines[].qty",
                    "operator": "greater",
                    "operand": {
                      "value": 2
                    }
                  },
                  {
                    "path": "lines[].#level",
                    "operator": "equals",
                    "operand": {
                      "value": 1
                    }
                  }
                ]
              }
            }
          }
        ],
        "columnAlign": [
          "left",
          "left",
          "right"
        ],
        "columnWidths": [
          {
            "kind": "auto"
          },
          {
            "kind": "fr",
            "value": 1
          },
          {
            "kind": "auto"
          }
        ]
      }
    ],
    "assets": {},
    "press": {
      "fields": [
        {
          "key": "invoice",
          "type": "object",
          "fields": [
            {
              "key": "number",
              "type": "string"
            },
            {
              "key": "issued",
              "type": "date"
            },
            {
              "key": "due",
              "type": "date"
            }
          ]
        },
        {
          "key": "customer",
          "type": "object",
          "fields": [
            {
              "key": "name",
              "type": "string"
            },
            {
              "key": "address",
              "type": "string"
            }
          ]
        },
        {
          "key": "lines",
          "type": "array",
          "itemType": "object",
          "fields": [
            {
              "key": "label",
              "type": "string"
            },
            {
              "key": "qty",
              "type": "number"
            },
            {
              "key": "total",
              "type": "number",
              "format": "amount"
            },
            {
              "key": "billed",
              "type": "boolean",
              "required": false
            },
            {
              "key": "sub_lines",
              "type": "array",
              "itemType": "object",
              "recursive": true
            }
          ]
        }
      ],
      "samples": [
        {
          "id": "march-invoice",
          "name": "March invoice",
          "json": "{\n  \"invoice\": {\n    \"number\": \"2026-031\",\n    \"issued\": \"2026-03-03\",\n    \"due\": \"2026-04-02\"\n  },\n  \"customer\": {\n    \"name\": \"Moulin de Vallis\",\n    \"address\": \"14 rue du Moulin, 69007 Lyon\"\n  },\n  \"lines\": [\n    {\n      \"label\": \"Guest books, bound\",\n      \"qty\": 12,\n      \"total\": 1440,\n      \"sub_lines\": [\n        {\n          \"label\": \"Cover, cloth\",\n          \"qty\": 12,\n          \"total\": 600,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Sewn text block\",\n          \"qty\": 12,\n          \"total\": 540,\n          \"sub_lines\": [\n            {\n              \"label\": \"Folding and gathering\",\n              \"qty\": 12,\n              \"total\": 180,\n              \"sub_lines\": [],\n              \"billed\": true\n            },\n            {\n              \"label\": \"Sewing on tapes\",\n              \"qty\": 12,\n              \"total\": 360,\n              \"sub_lines\": [],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Endpapers, marbled\",\n          \"qty\": 12,\n          \"total\": 300,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Slipcases\",\n      \"qty\": 12,\n      \"total\": 960,\n      \"sub_lines\": [\n        {\n          \"label\": \"Board and cloth\",\n          \"qty\": 12,\n          \"total\": 480,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Foil stamping\",\n          \"qty\": 12,\n          \"total\": 288,\n          \"sub_lines\": [\n            {\n              \"label\": \"Die engraving\",\n              \"qty\": 1,\n              \"total\": 150,\n              \"billed\": false,\n              \"sub_lines\": []\n            },\n            {\n              \"label\": \"Stamping run\",\n              \"qty\": 12,\n              \"total\": 138,\n              \"sub_lines\": [],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Assembly\",\n          \"qty\": 12,\n          \"total\": 192,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Proofs and samples\",\n      \"qty\": 2,\n      \"total\": 0,\n      \"sub_lines\": [\n        {\n          \"label\": \"Proof, hand-set\",\n          \"qty\": 1,\n          \"total\": 0,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Colour swatches\",\n          \"qty\": 1,\n          \"total\": 0,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Delivery, two pickups\",\n      \"qty\": 2,\n      \"total\": 180,\n      \"sub_lines\": [\n        {\n          \"label\": \"Courier, Lyon\",\n          \"qty\": 1,\n          \"total\": 60,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Courier, Paris\",\n          \"qty\": 1,\n          \"total\": 120,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    }\n  ]\n}\n"
        },
        {
          "id": "full-order",
          "name": "Full order",
          "json": "{\n  \"invoice\": {\n    \"number\": \"2026-031\",\n    \"issued\": \"2026-03-03\",\n    \"due\": \"2026-04-02\"\n  },\n  \"customer\": {\n    \"name\": \"Moulin de Vallis\",\n    \"address\": \"14 rue du Moulin, 69007 Lyon\"\n  },\n  \"lines\": [\n    {\n      \"label\": \"Guest books, bound\",\n      \"qty\": 12,\n      \"total\": 1596,\n      \"sub_lines\": [\n        {\n          \"label\": \"Cover, cloth\",\n          \"qty\": 12,\n          \"total\": 600,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Sewn text block\",\n          \"qty\": 12,\n          \"total\": 540,\n          \"sub_lines\": [\n            {\n              \"label\": \"Folding and gathering\",\n              \"qty\": 12,\n              \"total\": 180,\n              \"sub_lines\": [],\n              \"billed\": true\n            },\n            {\n              \"label\": \"Sewing on tapes\",\n              \"qty\": 12,\n              \"total\": 360,\n              \"sub_lines\": [],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Endpapers, marbled\",\n          \"qty\": 12,\n          \"total\": 300,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Headbands\",\n          \"qty\": 12,\n          \"total\": 96,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Packing\",\n          \"qty\": 1,\n          \"total\": 60,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Slipcases\",\n      \"qty\": 12,\n      \"total\": 960,\n      \"sub_lines\": [\n        {\n          \"label\": \"Board and cloth\",\n          \"qty\": 12,\n          \"total\": 480,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Foil stamping\",\n          \"qty\": 12,\n          \"total\": 288,\n          \"sub_lines\": [\n            {\n              \"label\": \"Die engraving\",\n              \"qty\": 1,\n              \"total\": 150,\n              \"sub_lines\": [],\n              \"billed\": true\n            },\n            {\n              \"label\": \"Stamping run\",\n              \"qty\": 12,\n              \"total\": 138,\n              \"sub_lines\": [],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Assembly\",\n          \"qty\": 12,\n          \"total\": 192,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Boxes, made to order\",\n      \"qty\": 6,\n      \"total\": 840,\n      \"sub_lines\": [\n        {\n          \"label\": \"Lid and base\",\n          \"qty\": 6,\n          \"total\": 420,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Lining, linen\",\n          \"qty\": 6,\n          \"total\": 240,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Ribbon pulls\",\n          \"qty\": 6,\n          \"total\": 36,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Foil label\",\n          \"qty\": 6,\n          \"total\": 144,\n          \"sub_lines\": [\n            {\n              \"label\": \"Die engraving\",\n              \"qty\": 1,\n              \"total\": 90,\n              \"sub_lines\": [],\n              \"billed\": true\n            },\n            {\n              \"label\": \"Stamping run\",\n              \"qty\": 6,\n              \"total\": 54,\n              \"sub_lines\": [],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Portfolios\",\n      \"qty\": 8,\n      \"total\": 536,\n      \"sub_lines\": [\n        {\n          \"label\": \"Spine and boards\",\n          \"qty\": 8,\n          \"total\": 320,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Corner protectors\",\n          \"qty\": 8,\n          \"total\": 128,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Fittings\",\n          \"qty\": 8,\n          \"total\": 88,\n          \"sub_lines\": [\n            {\n              \"label\": \"Rings\",\n              \"qty\": 8,\n              \"total\": 64,\n              \"sub_lines\": [],\n              \"billed\": true\n            },\n            {\n              \"label\": \"Rivets\",\n              \"qty\": 8,\n              \"total\": 24,\n              \"sub_lines\": [],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Repairs\",\n      \"qty\": 5,\n      \"total\": 445,\n      \"sub_lines\": [\n        {\n          \"label\": \"Re-backing\",\n          \"qty\": 3,\n          \"total\": 210,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Re-sewing\",\n          \"qty\": 2,\n          \"total\": 160,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Leather dressing\",\n          \"qty\": 5,\n          \"total\": 75,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Delivery\",\n      \"qty\": 2,\n      \"total\": 180,\n      \"sub_lines\": [\n        {\n          \"label\": \"Courier, Lyon\",\n          \"qty\": 1,\n          \"total\": 60,\n          \"sub_lines\": [],\n          \"billed\": true\n        },\n        {\n          \"label\": \"Courier, Paris\",\n          \"qty\": 1,\n          \"total\": 120,\n          \"sub_lines\": [],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    }\n  ]\n}\n"
        },
        {
          "id": "deep-scope",
          "name": "Deep scope",
          "json": "{\n  \"invoice\": {\n    \"number\": \"2026-031\",\n    \"issued\": \"2026-03-03\",\n    \"due\": \"2026-04-02\"\n  },\n  \"customer\": {\n    \"name\": \"Moulin de Vallis\",\n    \"address\": \"14 rue du Moulin, 69007 Lyon\"\n  },\n  \"lines\": [\n    {\n      \"label\": \"Display stand\",\n      \"qty\": 1,\n      \"total\": 900,\n      \"sub_lines\": [\n        {\n          \"label\": \"Frame\",\n          \"qty\": 1,\n          \"total\": 900,\n          \"sub_lines\": [\n            {\n              \"label\": \"Timber\",\n              \"qty\": 1,\n              \"total\": 900,\n              \"sub_lines\": [\n                {\n                  \"label\": \"Oak battens\",\n                  \"qty\": 1,\n                  \"total\": 900,\n                  \"sub_lines\": [\n                    {\n                      \"label\": \"Finishing\",\n                      \"qty\": 1,\n                      \"total\": 900,\n                      \"sub_lines\": [\n                        {\n                          \"label\": \"Sanding\",\n                          \"qty\": 1,\n                          \"total\": 400,\n                          \"sub_lines\": [],\n                          \"billed\": true\n                        },\n                        {\n                          \"label\": \"Oiling\",\n                          \"qty\": 1,\n                          \"total\": 500,\n                          \"sub_lines\": [\n                            {\n                              \"label\": \"First coat\",\n                              \"qty\": 1,\n                              \"total\": 300,\n                              \"sub_lines\": [\n                                {\n                                  \"label\": \"Dilution test\",\n                                  \"qty\": 1,\n                                  \"total\": 300,\n                                  \"sub_lines\": [],\n                                  \"billed\": true\n                                }\n                              ],\n                              \"billed\": true\n                            },\n                            {\n                              \"label\": \"Second coat\",\n                              \"qty\": 1,\n                              \"total\": 200,\n                              \"sub_lines\": [],\n                              \"billed\": true\n                            }\n                          ],\n                          \"billed\": true\n                        }\n                      ],\n                      \"billed\": true\n                    }\n                  ],\n                  \"billed\": true\n                }\n              ],\n              \"billed\": true\n            }\n          ],\n          \"billed\": true\n        }\n      ],\n      \"billed\": true\n    },\n    {\n      \"label\": \"Delivery\",\n      \"qty\": 1,\n      \"total\": 60,\n      \"sub_lines\": [],\n      \"billed\": true\n    }\n  ]\n}\n"
        }
      ],
      "activeSample": "march-invoice"
    }
  },
  "docTheme": "light",
  "docAccent": "#2dcea8",
  "kind": "typst"
}
