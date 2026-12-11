// things-defaults.js — the built-in "Things To Do" content (regions and their places).
// Shown until an admin saves their own version in Admin Dashboard → Things To Do.
// The section heading and intro come from translations.js, so they exist in every language.
function thingsBuiltIn() {
  const tr = (key) => {
    const out = {};
    if (typeof translations !== 'undefined') for (const l of ['en', 'es', 'de', 'ar', 'am']) if (translations[l] && translations[l][key]) out[l] = translations[l][key];
    return out;
  };
  return {
    heading: tr('gallery_page_title'),
    intro: tr('gallery_page_subtitle'),
    regions: [
      {
        "slug": "addis-ababa",
        "label": {
          "en": "Federal Capital"
        },
        "name": {
          "en": "Addis Ababa"
        },
        "summary": {
          "en": "Ethiopia's capital — museums, markets, and the country's best coffee culture."
        },
        "intro": {
          "en": "Ethiopia's capital and largest city — a high-altitude mix of markets, museums, and some of the best coffee in the world, since this is where it all began."
        },
        "image": null,
        "places": [
          {
            "tag": {
              "en": "Museum"
            },
            "title": {
              "en": "National Museum of Ethiopia"
            },
            "text": {
              "en": "Home to Lucy, the 3.2-million-year-old hominid fossil that changed how we understand human origins."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Market"
            },
            "title": {
              "en": "Mercato"
            },
            "text": {
              "en": "One of the largest open-air markets in Africa — spices, textiles, and everyday city life in full motion."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Tradition"
            },
            "title": {
              "en": "Coffee Ceremony Houses"
            },
            "text": {
              "en": "Sit down for the full ritual: roasting, grinding, and brewing coffee the traditional way, often over an hour."
            },
            "image": null
          }
        ]
      },
      {
        "slug": "tigray",
        "label": {
          "en": "Historic North"
        },
        "name": {
          "en": "Tigray"
        },
        "summary": {
          "en": "Cliffside rock churches and the ancient obelisks of the Aksumite kingdom."
        },
        "intro": {
          "en": "Ethiopia's northernmost region — home to cliffside rock churches and the ancient obelisks of the Aksumite kingdom, one of the great civilizations of the ancient world."
        },
        "image": null,
        "places": [
          {
            "tag": {
              "en": "Architecture"
            },
            "title": {
              "en": "Gheralta Rock Churches"
            },
            "text": {
              "en": "Churches carved into sheer cliff faces, some reachable only by a scramble up bare rock."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Ancient History"
            },
            "title": {
              "en": "Aksum Obelisks"
            },
            "text": {
              "en": "Towering stone monuments from the Aksumite Empire, some over 1,700 years old."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Heritage"
            },
            "title": {
              "en": "Church of St. Mary of Zion"
            },
            "text": {
              "en": "Said by tradition to house the Ark of the Covenant."
            },
            "image": null
          }
        ]
      },
      {
        "slug": "amhara",
        "label": {
          "en": "Ancient Highlands"
        },
        "name": {
          "en": "Amhara"
        },
        "summary": {
          "en": "Lalibela's rock-hewn churches, the Simien Mountains, and the castles of Gondar."
        },
        "intro": {
          "en": "Home to Lalibela's rock-hewn churches, the dramatic Simien Mountains, and the castles of Gondar — one of the most visited regions in the country, for good reason."
        },
        "image": null,
        "places": [
          {
            "tag": {
              "en": "UNESCO Site"
            },
            "title": {
              "en": "Lalibela Rock Churches"
            },
            "text": {
              "en": "Eleven medieval churches carved downward into solid volcanic rock, still active places of worship today."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Trekking"
            },
            "title": {
              "en": "Simien Mountains National Park"
            },
            "text": {
              "en": "Jagged escarpments, gelada monkey troops, and some of the best highland trekking in Africa."
            },
            "image": null
          },
          {
            "tag": {
              "en": "History"
            },
            "title": {
              "en": "Gondar's Royal Castles"
            },
            "text": {
              "en": "17th-century castle complex, sometimes called the 'Camelot of Africa'."
            },
            "image": null
          }
        ]
      },
      {
        "slug": "afar",
        "label": {
          "en": "Desert Frontier"
        },
        "name": {
          "en": "Afar"
        },
        "summary": {
          "en": "The Danakil Depression — sulfur springs, salt flats, and an active volcano."
        },
        "intro": {
          "en": "One of the hottest, lowest, and most otherworldly places on the planet — home to the Danakil Depression, active volcanoes, and vast salt flats."
        },
        "image": null,
        "places": [
          {
            "tag": {
              "en": "Geology"
            },
            "title": {
              "en": "Danakil Depression"
            },
            "text": {
              "en": "Neon-colored sulfur springs and acid pools in a landscape that looks like nowhere else on Earth."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Adventure"
            },
            "title": {
              "en": "Erta Ale Volcano"
            },
            "text": {
              "en": "One of the few volcanoes on Earth with a semi-permanent lava lake, reachable by overnight trek."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Culture"
            },
            "title": {
              "en": "Salt Caravans"
            },
            "text": {
              "en": "Afar communities have mined and transported salt across these flats by camel for centuries."
            },
            "image": null
          }
        ]
      },
      {
        "slug": "oromia",
        "label": {
          "en": "Highlands & Rift Valley"
        },
        "name": {
          "en": "Oromia"
        },
        "summary": {
          "en": "Ethiopia's largest region — Bale Mountains, Rift Valley lakes, and coffee country."
        },
        "intro": {
          "en": "Ethiopia's largest region by area — stretching from Rift Valley lakes to highland forests, and home to the birthplace of coffee itself."
        },
        "image": null,
        "places": [
          {
            "tag": {
              "en": "Nature"
            },
            "title": {
              "en": "Bale Mountains National Park"
            },
            "text": {
              "en": "High-altitude moorland home to the Ethiopian wolf, one of the rarest canids on Earth."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Geology"
            },
            "title": {
              "en": "Sof Omar Caves"
            },
            "text": {
              "en": "One of the largest cave systems in Africa, carved by the Web River."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Origins"
            },
            "title": {
              "en": "Coffee Forests of Jimma"
            },
            "text": {
              "en": "Wild coffee still grows in these forests — widely considered coffee's birthplace."
            },
            "image": null
          }
        ]
      },
      {
        "slug": "south-peoples",
        "label": {
          "en": "Far South"
        },
        "name": {
          "en": "South Peoples"
        },
        "summary": {
          "en": "The Omo Valley and Konso — among the most culturally diverse places on Earth."
        },
        "intro": {
          "en": "Home to the Omo Valley and Konso Highlands — among the most culturally diverse regions on Earth, with dozens of distinct communities and traditions."
        },
        "image": null,
        "places": [
          {
            "tag": {
              "en": "Culture"
            },
            "title": {
              "en": "Omo Valley Communities"
            },
            "text": {
              "en": "Dozens of distinct ethnic groups, each with their own dress, ceremony, and way of life."
            },
            "image": null
          },
          {
            "tag": {
              "en": "UNESCO Site"
            },
            "title": {
              "en": "Konso Cultural Landscape"
            },
            "text": {
              "en": "Centuries-old dry-stone terraces built into steep hillsides, still farmed today."
            },
            "image": null
          },
          {
            "tag": {
              "en": "Nature"
            },
            "title": {
              "en": "Lake Chamo"
            },
            "text": {
              "en": "Home to some of the largest Nile crocodiles in Africa, visited by boat."
            },
            "image": null
          }
        ]
      }
    ]
  };
}
