# Sources and artwork

The bundled [Cricsheet](https://cricsheet.org/) archive is adapted from the [ODI and T20I downloads](https://cricsheet.org/downloads/) and made available under the [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). See [Cricsheet licensing](https://cricsheet.org/licensing/). The included subset retains match IDs and recorded names. To rebuild it, put odis_json.zip and t20s_json.zip in one directory and run `python scripts/import_matches.py path/to/directory`.

Dates and times come from [BCCI](https://www.bcci.tv/series/international/65d2b784-4a75-41ca-8415-a345042030d6/sri-lanka-in-india-9061) and [Cricket Australia](https://www.cricket.com.au/news/4473637/). Articles are original summaries based on archived deliveries, the fixture lists and [ICC reports](https://www.icc-cricket.com/tournaments/world-test-championship/news/state-of-play-as-the-icc-world-test-championship-2025-27-resumes). Archive rankings use the selected matches only.

The app uses flag-icons, Lucide and Inter from the client dependencies.

## Generated artwork

The built-in image generation tool produced the following original editorial illustrations. These are illustrative scenes. They do not document the actual events. Files are WebP assets in [client/public/images](client/public/images/). The two generation prompts follow.

### india.webp

Use case: photorealistic-natural. Generate a single wide 2:1 landscape editorial sports action photograph for the lead story of a cricket news website. Pure photo, no interface, no headlines or watermarks. Shot at a packed international cricket stadium in a day match. A triumphant athletic adult Indian male cricketer in striking royal blue India T20 national team short sleeve kit with vivid orange shoulder accents, dark navy batting helmet with metal grille and tiny Indian flag, neat short black beard and white padded batting gloves, playing a spectacular lofted drive, with his cricket bat high in the air in follow through. Powerful athletic pose with both hands together on the handle and arms outstretched, eyes looking up towards the left following the ball, full of energy. Camera sees his face clearly from a front three quarter angle, waist up, large. His face should be just right of centre, at 63 percent across and 34 percent down from top. Bat extends diagonally to upper left. Sunlit detail on his face, helmet and bright blue jersey, foreground in razor sharp focus, beautiful realistic photographic detail. Big softly blurred background crowd dotted with orange white and green Indian flags and blue shirts, dark stadium stands. Bold high contrast, natural color, professional action photography with fast shutter, 400mm lens bokeh, candid wire service quality. Compose so the lower left is mostly darker blurred crowd, for text I will add separately. No overlays, no graphic effects, no giant lettering, no ads, no extra players in focus.

### aus.webp, pak.webp, ground.webp, eng.webp, nz.webp, sa.webp, women.webp, wi.webp, ball.webp

Use case: photorealistic-natural. Create a SINGLE photographic contact sheet, LANDSCAPE 3:2 image, a precise 3 columns by 3 rows mosaic containing exactly NINE different 3:2 rectangular photos. All nine have equal dimensions. Completely edge-to-edge tiles with no padding, absolutely NO gaps, white lines, dividers or borders. Realistic international professional cricket sports journalism shots, professional telephoto quality, vivid colors, sharp and strong, clear subjects, shallow depth of field. Each photo is shot independently, each has its own background. Each athlete is fictional, adult. No headlines, letters, watermarks or graphics.
Top row left: Australian men's cricket team in golden yellow ODI shirts with green trim and yellow caps, group huddle of three players celebrating a wicket, close up faces, outdoors green pitch and crowd.
Top row middle: Pakistani young male fast bowler dark green jersey, celebrating a wicket with his arms outstretched and shouting, day stadium.
Top row right: dramatic aerial wide angle view high in the grandstands of a huge packed oval cricket ground, bright green, visible cricket pitch, flood lights and spectacular pink-orange vivid sunset with blue sky at dusk.
Middle row left: two smiling England men's test cricket team players on a pitch wearing white collared shirts and navy caps, one showing the other the red cricket ball.
Middle row middle: male cricket batsman in New Zealand black kit in black helmet and gloves playing a hook shot, close-up, grey blurred stadium.
Middle row right: South African black male fast bowler in vibrant green and yellow south africa jersey mid bowling action, fierce expression on face, stadium behind.
Bottom row left: Indian women's cricket team in bright blue kit, two players high-fiving while laughing together, against a blurred green background, close-up.
Bottom row middle: portrait close-up of West Indies male cricket batter in a deep maroon jersey with yellow piping, helmet with grille, holding bat, bright tropical sun.
Bottom row right: Macro shot of a beautiful worn red leather cricket ball with white stitching next to wooden cricket bat on the lush grass of a cricket field, late afternoon.
Make sure all nine tiles fill the entire photo sheet perfectly.
