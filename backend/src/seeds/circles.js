// The first post in each circle develops into the first discussion, then a guide.
// A leading > is a reply from the author to the preceding top-level comment.
const thread = (image, title, body, ...comments) => ({ image, title, body, comments });
const article = (image, format, title, summary, body, ...comments) =>
  ({ image, format, title, summary, body, comments });

export const circles = [
  {
    slug: 'slow-frames', name: 'Slow Frames', icon: '📷', cover: 'night',
    category: 'Arts and Creativity', topic: 'Culture', tags: ['film', 'street photography', 'printing'],
    description: 'Street photographers sharing contact sheets, missed frames and small editions. We take the last bus home.',
    rule: 'Ask before posting a recognizable portrait. Give the photographer a question to work with.',
    announcement: ['Sunday print swap', 'Bring two small prints and the frame on either side of your favorite. We’ll hang sequences on the wire by the sink.'],
    chat: ['Who has the little red light meter?', 'In the side pocket of the loan bag. Batteries are new.', 'Found it! I’ll leave it with the trays after the walk.', 'I can take the late shift in the darkroom.'],
    posts: [
      thread('film', 'Frame 18 or frame 19?', 'In 18 the girl in the yellow coat is dead center. In 19 she’s almost gone, but the man waiting for the bus has just noticed her. I’ve printed both and keep coming back to the second one.', 'The glance gives me somewhere to go after I see the coat.', '> Exactly. In the first one my eye stops at the coat.', 'Try them small. You might lose the glance on a postcard.'),
      thread('yellow', 'The camera came back with a note', 'Someone returned the little rangefinder to the library with a scrap of paper taped to the back. “At 4pm the light is lovely in the old ticket hall.” I went. They were right.', 'Can we make that a tradition?', '> I left a suggestion for the flower market near Howrah Bridge.'),
      thread('neon', 'Blue hour lasted nine minutes', 'Rain turned the crossing into a light box. My shoes are still drying under the fan.', 'That stripe of red all the way down the street!'),
      thread('street', 'A walk without the usual lens', 'I had a plan for Saturday. Same corner, same focal length, a frame every five minutes. Then I opened the bag and found my housemate’s portrait lens.\n\nFor half an hour I backed into things. Eventually I sat down on a low wall and let the street pass across the frame. A tailor shaking chalk off a sleeve. Two schoolbags swinging in time. The folded end of a blue umbrella.\n\nI’d spent six months trying to get the whole block into one photograph. I think I prefer these little pieces of it. I’m printing a strip long enough to fold into a pocket.', 'Accordion fold? I have a bone folder you can borrow.', '> Yes please. My thumbnail leaves a dent.', 'Would love to see the order you put them in.'),
      thread('oldCity', 'A second look at Kolkata', 'The print shop owner lent me a stack of old street photographs. I recognised the bend in the road before I recognised a single building.', 'Did you find the cinema?', '> Yes! You can just see the edge of the sign.'),
    ],
    talks: [
      thread('lens', 'How do you choose between two nearly identical frames?', 'At the print swap we disagreed about a single glance. What do you look for after you’ve ruled out technical problems?', 'Cover one with paper, then switch. I notice what I miss much faster than what I like.', '> I tried this with the two bus photos. The empty corner suddenly mattered.', 'For a series I put the previous picture on the table too. The best standalone frame sometimes repeats a gesture.', 'Sleep on it. I’m a terrible editor the day I get my scans back.'),
      thread('camera', 'Is a whole roll on one corner a useful exercise?', 'Our walk leader wants us to stay within ten paces of the bakery. I’m afraid I’ll spend the last twenty frames photographing pigeons.', 'Give each third of the roll a distance. Start close enough to see crumbs.', '> That feels much more doable.', 'I tried it at a ferry terminal. The waiting was the interesting bit.'),
      thread('', 'How much context belongs in a caption?', 'I have names and a page of notes for each portrait. At the gallery the labels are competing with the pictures.', 'I’d put the long interviews in a handout.', 'Ask each person to choose a line. You’ll hear ten different voices.'),
    ],
    articles: [
      article('camera','guide','Editing a contact sheet with a strip of paper','A small print, a quiet table and three passes through a roll of film.', `## Start too small
Print the whole roll on one sheet. Keep the gaps between pictures narrow enough that you can see a person walk from one frame into the next. If you shoot digitally, make a grid in capture order and hide the ratings. Leave the filenames visible. You will want them later.

Give a friend a soft pencil. Ask them to mark the first three places their eyes stop. They have no idea how long you stood in the rain to get the picture in the bottom corner. That is exactly why you want them there.

## Hide the favorite
Cut two windows in a sheet of scrap paper. Slide them over adjacent frames. Now cover the one you fought hardest to get. What leaves with it? At our print swap a yellow coat stayed in both frames, but in only one of them did a stranger lift his head from his paper.

> Describe the change in a verb. Someone looks up. A door closes. A shadow touches a shoe.

## Check the size you plan to use
We nearly chose the second picture for a postcard. At that size the stranger’s eyes were two dots in a patch of grey. It worked beautifully on a larger sheet, so we made a foldout instead.

## Make a paper dummy
Take an ordinary A4 sheet and fold it in half twice. Number the panels before you cut anything. Lay the pictures down with a bit of tape at the top edge so you can flip them over without disturbing the sequence. Include the cover and the last page. Those two pictures will spend a lot of time next to one another when somebody puts your booklet face down.

For our first little newspaper about Kolkata, I opened with a wide shot of the tram lines. The next three pictures all had a strong diagonal crossing the frame. It felt very tidy on the table. Turning the pages felt like reading the same sentence four times.

We slipped in a square picture of a tea glass on a counter. It gave the reader a moment to stop, and the next street suddenly looked much busier. I had rejected that little picture on every pass through the negatives.

## Run a reading test
Give the folded copy to someone on the bus ride home. Try to stay quiet while they turn the pages. Watch where their thumb rests, which spread they return to and whether they notice the picture that runs across the fold. Ask what they remember after they have put the paper away.

A friend remembered the girl in the coat but thought she was arriving. I had been certain she was leaving. I went back to the two frames and realized I had supplied an entire story from the five minutes I spent waiting at the stop. The picture could hold either reading. I took the direction of travel out of the caption.

## Budget for one last proof
Print the final sequence on the cheapest paper you expect to use. Put it under a tube light, then look again by a window. In our first run the shadows in the bus shelter came out as one dark shape. We opened them slightly and printed just that panel again before sending the file to the shop.

## Save the near misses
Write the frame numbers and a short reason on the back of the proof. Put it in the sleeve with the negatives. When you edit the next roll, begin by looking at the last pair again. One of the pictures might finally have a neighbor.`, 'I used two old train tickets as the mask. Perfect size.', '> Keeping a pair in my negative binder now.'),
      article('city','notes','The roof at half past five','Three lines from a notebook above the print shop.', `The tank throws a longer shadow than the tower. I put the camera on the parapet and waited for it to cross the white wall.

At 5:32 a line of laundry went up. At 5:34 the wind died.

> Come back in winter when the sun gets behind the greenhouse.`, 'Please keep the times in the exhibition caption.'),
    ],
  },
  {
    slug: 'second-cup', name: 'Second Cup', icon: '☕', cover: 'cafe',
    category: 'Lifestyle', topic: 'Learning', tags: ['coffee', 'bread', 'tasting'],
    description: 'Breakfast experiments from home kitchens and neighborhood cafés. Bring a recipe, a question or the heel of a very good loaf.',
    rule: 'Include quantities when you share a recipe so someone else can try it.',
    announcement: ['Counter tasting this Friday', 'Two grinders, the same coffee and a stack of blue cups. Drop in before the bread delivery at nine.'],
    chat: ['Can someone bring the small filters?', 'Brown or white?', 'Either. Yaar, we’re out of both somehow.', 'Found a sleeve in the catering box. See you at eight.'],
    posts: [
      thread('coffee','My second cup always tastes sweeter','Same beans from Chikmagalur, same kettle, same sleepy person. This morning I poured half the first brew into a cold mug and left it for ten minutes. There was the peach I’d been looking for.', 'Did you rinse the filter on both?', '> Yes, same filter actually. I split one brew between the mugs.', 'Try the same thing with someone else pouring. I always guess wrong.'),
      thread('loaf','Finally, a crust that sings','Put my ear to the loaf and heard the tiniest series of clicks. The whole kitchen went quiet for it.', 'I call that the bread radio.'),
      thread('latte','A leaf with a mind of its own','My first attempt at a fern came out looking like a turnip. Keeping it here for the record.', 'The stem is lovely though!', '> I can reliably draw a stem. Everything above that is a surprise.'),
      thread('window','What the window seats taught me','We had a queue at the door and four empty tables in the middle. I thought the room was too dark, so I borrowed lamps from upstairs. No change.\n\nThen a regular said she liked the ledge at the window because she could put her bag somewhere dry. We put a hook under every table on Tuesday. This morning the middle filled up first. The lamps are going back upstairs.', 'You’ve solved my exact problem on wet days.', 'Now please tell the people who design station bathrooms.'),
      thread('beans','A paper bag from last spring','Found the old roast notes tucked into my grinder box. Apparently I described this lot as “the smell when you open the cupboard with the jam in it.” Still the most helpful note I’ve written.', 'I know exactly which cupboard you mean.'),
    ],
    talks: [
      thread('cup','When should we taste a coffee to compare two brews?','A hot cup and a cool cup can lead me to completely different grind settings. How do you keep the comparison fair in a kitchen?', 'I put both cups on the same metal tray and wait until I can hold them comfortably.', 'We taste twice, once warm and once when the dishes are done.', '> The dishes are a better timer than my phone on a busy morning.', 'Swap the mugs too. Our heavy blue ones stay hot forever.'),
      thread('bread','What do you do with the ends of a bakery run?','We have a small bag of heels left every afternoon. The kitchen makes crumbs twice a week and we still have more than we need.', 'Bread salad with the tomato stall next door?', '> I spoke to them today. They have a tray of split tomatoes by lunch.', 'We cube and freeze ours for the soup counter.'),
      thread('tumbler', 'Anyone making filter coffee in the office pantry?', 'I can get a decent cup with a scale at home. The office has a kettle, a mug and a teaspoon with a bent handle.', 'Mark a line inside the jug once. Then you only need to count scoops.', 'Take your scale in for a day and get to know that particular spoon.'),
    ],
    articles: [
      article('espresso','explainer','A fair coffee comparison before work','How to separate the effect of the mug from the effect of the grind.', `## Make one brew first
Put two similar cups on the counter. Pour a little into each in turn until the pot is empty. That way neither person gets all the concentrated liquid from the beginning of the pour. Set one aside while you taste the other.

## Borrow a pair of hands
Ask someone to mark the undersides with pencil and switch the cups while you face the sink. Take a sip from each, then change the order. On our first morning I picked the one on the left three times in a row. We had poured the same coffee into both.

## Change the grind
Once you know how much variation your mugs introduce, brew two small batches. Keep the dose, water and pouring pattern steady. Note which one finished first. Let the hotter one catch up before you make a judgment.

> Write down a flavor you could find in your kitchen. Toast, jam and orange peel are useful because you can smell them again.

## Try the last mouthful
Put the dishes away and taste again. A cup that seemed sharp on the first pass might finish sweet. If you usually drink at your desk over half an hour, this last sip deserves a vote too.`, 'The left cup wins at my house too. Swapping the order helped.', 'We tried this with tea and two different pots.'),
      article('bread','freeform','The heel belongs to the cook','A little kitchen ritual at the end of the morning shift.', `By eleven there’s a row of heels on the cutting board. The new cook always asks permission before taking one. By week two they know the rule.

Toast it hard, rub a tomato across the cut face and eat it standing by the back door. If you can hear the delivery van reversing, you’ve got about a minute.`, 'This was my lunch today. Extra olive oil.'),
    ],
  },
  {
    slug: 'tiny-plots', name: 'Tiny Plots', icon: '🌿', cover: 'balcony',
    category: 'Science', topic: 'Learning', tags: ['balcony', 'gardening', 'urban ecology'],
    description: 'Windowsills, rented terraces and the science of keeping a few pots alive through a hot week.',
    rule: 'Share the hours of sun and the size of the container with each growing question.',
    announcement: ['Seed library is open', 'Take an envelope from the blue tin. Write your neighborhood and sowing month on the back when you return seeds.'],
    chat: ['Is anyone dividing mint?', 'Please take mine. It has occupied the washing bucket.', 'I’ll bring two pots and a saucer.', 'Leave one at the gate for me if there’s enough.'],
    posts: [
      thread('pots','The sunny window is sunny for exactly 47 minutes','I left little pieces of tape at the edge of the light all day. The basil has been living in the bright reflection of the building opposite.', 'I have the mirror version of this. West wall glows at lunch.', '> Does yours get hot too? My pot is warm but the soil stays wet.', 'Take another set of marks in a month. Our sun clears the next building in March.'),
      thread('seedlings','Two leaves!','Ten days of staring at a pot of dirt and then this happened while I was making tea.', 'The tiny helmet of soil on top is the best bit.'),
      thread('compost','Our building finally has a compost rota','Our apartment association tried three spreadsheets before we put a peg with a flat number on the bin. Whoever empties the kitchen bucket passes it along. No group chat reminders for a whole week.', 'We use the same trick for the watering can.', '> Borrowing that for the rooftop beds.'),
      thread('green','Basil for the whole landing','The first cutting, from a stall in Indiranagar, was a rescue from a bunch I bought for dinner. It grew roots in an old jam jar next to the sink. I potted it up, pinched the top and put that back in the jar.\n\nBy the fourth round I was running out of windowsill. The woman next door took two and left a bowl of lemons in their place. Now there are little green plants on three floors of the building. I keep thinking about the original bunch and how close it came to going straight into the sauce.', 'This is how we ended up with a corridor full of spider plants.', 'Would a cutting survive the bus ride to the swap?', '> I’ll wrap the roots in damp paper. Come by after lunch.'),
      thread('tomato','First tomato above street level','I counted eleven yellow flowers this morning. One has a tiny green marble behind it. I’ve moved the chair so I can see it from the kitchen.', 'Please tell me the chair is for the tomato.'),
    ],
    talks: [
      thread('balcony','How do you map light in a rented flat?','The lease says south facing. The basil has other evidence. I’d like a way to compare the sill, the landing and the strip by the rail.', 'Hold a pencil above the soil. If the shadow has a sharp edge I mark direct sun.', '> I can do that from the kitchen without leaning over the rail.', 'Keep a cloudy day separate. I lost a week averaging everything together.', 'A phone photo from the same spot every hour worked for me.'),
      thread('plants','Who waters while you’re away?','We’re setting up a neighbor exchange for the school holidays. How do you describe just enough water to someone who doesn’t know the plants?', 'Leave the right measuring cup by each group of pots.', 'I put the thirsty ones on a blue tray. Everything else gets left alone.', '> Color coding will work for the kids too.'),
      thread('', 'What earned its space on a narrow sill?', 'Mine fits three small pots and the cat has claimed one. I’m looking for something I’ll actually use more than once a week.', 'Chives. A few snips for eggs every morning.', 'Mint, in a pot of its own. Always.'),
    ],
    articles: [
      article('garden','research','A one-day light survey for a small garden','What we learned by comparing three pots around one apartment.', `## Mark the positions
Draw the room as a rectangle. Put a dot where each pot sits and write down the height of the soil. Our kitchen sill and the floor directly below it looked equally bright from the doorway. Down at leaf level the lower pot was in shade.

## Make a simple key
We used a solid dot for a crisp pencil shadow, a half circle for a soft one and a dash when we could see no shadow at all. A blank meant we missed a reading. Preserve that distinction when you compare notes.

## Walk the same route
Check the three places in the same order whenever the hour changes. Write down the weather once for the whole row. If a building casts a shadow halfway through a check, add the time in the margin.

## What changed
The landing got the longest stretch of direct light before lunch. The kitchen looked brighter right up to sunset but had a single short patch. We moved one basil pot to the landing and kept a second on the sill to compare new growth.

> Keep the map. The same window can tell a different story when the sun moves past the roofline next month.`, 'The blank versus dash distinction saved my second attempt.', '> I used to count my lunch break as an hour of shade.'),
      article('seedlings','notes','A seed swap label worth keeping','Five pieces of information that survived a rainy market day.', `## On the front
Write the plant, variety and year collected in pencil. Our ink labels ran in the first shower.

## On the flap
Add the month you sowed it and the number of days before you saw a shoot. Leave a little space for the next gardener to add a date.`, 'I’m adding a line for pot size too.'),
    ],
  },
  {
    slug: 'quiet-pager', name: 'Quiet Pager', icon: '🛠', cover: 'server',
    category: 'Technology', topic: 'Engineering', tags: ['reliability', 'operations', 'software'],
    description: 'Engineers and support teams trading small fixes from busy systems. Show the incident timeline and what changed afterward.',
    rule: 'Remove names, credentials and customer data from every example.',
    announcement: ['Incident clinic on Wednesday', 'Bring a timeline with three timestamps. We will draw the handoffs on the big screen and look for missing information.'],
    chat: ['Can someone review the new status page copy?', 'I’m reading it on my phone. The time zone drops off the edge.', 'Good catch. Moved it under the heading.', 'Much better. I can read the whole update now.'],
    posts: [
      thread('editor','Our loudest alert was a perfectly healthy queue','Every morning the shops upload stock at the same time. The queue jumps, the pager rings, and six minutes later everything is fine. Yesterday a single job sat there for two hours in a queue of three. Silence.', 'Do you record when each job first came in?', '> Yes, but we reset that time on retry. Just found the line.', 'Our support team spotted this before we did. They knew which receipt was late.'),
      thread('laptop','The best line in the handover','“I already called the venue. They know.” Saved me an awkward second phone call at midnight.', 'Stealing this for the support log.'),
      thread('', 'Small win for the weekend crew', 'A ticket now includes the link to the exact chart that raised it. The first person to try it on Saturday sent a single heart emoji.', 'I especially love when it preserves the time range.', '> It does now. Thank you.'),
      thread('code','How a printer became part of the release process','For our last show we tested checkout on three phones, a tablet and the oldest laptop in the office. We checked the email in two languages. The ticket scanned at the gate.\n\nAt doors open a family arrived with a paper ticket. The venue printer had cropped the right edge of the code. Someone had to search for every booking by hand.\n\nThis morning we put a cheap printer next to the test phones. There is a line on the release sheet now that says “fold it, put it in your pocket, then scan it.”', 'One of our venues in Jaipur runs the printer in economy mode. Worth trying that too.', 'I’m adding a photo of the paper ticket to our release notes.'),
      thread('computer','I deleted the second retry loop','The client retried three times. The worker retried three times. One flaky request had a surprisingly busy afternoon.', 'How did you decide which one to keep?', '> Kept the worker. It knows whether the request is still useful.'),
    ],
    talks: [
      thread('server','Should an alert follow the oldest job or the queue length?', 'We can clear thousands of small jobs while a single order waits. What would you put on the pager for a tiny team?', 'Page on the customer promise. If receipts take ten minutes, show me how many are about to miss that.', '> That gives me a threshold I can explain to the box office.', 'Keep queue length on the chart for diagnosis. It tells you if the problem is spreading.', 'Watch the gaps too. An empty queue can mean the import stopped.'),
      thread('screen','How much detail belongs in a public incident update?', 'The engineer wants to explain the cache. The support desk wants the first sentence to say whether to try again.', 'Start with the next action for someone holding a card.', 'We added the time of the next update. The repeat calls dropped almost immediately.'),
      thread('', 'What do you test on the oldest phone in the drawer?', 'Our end-to-end run takes twenty minutes. I have five before the volunteer leaves with the device.', 'Open a ticket from an email on the train with patchy reception.', '> Good one. The barcode disappears when I switch apps.'),
    ],
    articles: [
      article('laptop','guide','A queue dashboard the box office can read','Four panels that start with the oldest unfulfilled order and end with the next action.', `## Begin with the receipt
Ask the person answering the phone to finish this sentence. “A customer should have their ticket by…” Put that interval above the chart with the unit written out. A number like 600 is easy to misread in the middle of a call.

## Keep the original clock
Store when an order first entered the system separately from the latest attempt. Walk a test order through one retry and watch the age change. If it drops to zero you are measuring the worker’s patience instead of the customer’s wait.

## Draw the shape of the delay
Show the oldest age next to a count of orders past the promise. One ancient order and a hundred slightly late ones call for different responses. Put arrival and completion rates on the same time axis below them.

## Rehearse a quiet failure
In a local test, pause the importer while the worker keeps running. Watch the queue drain. Ask a teammate to tell you whether orders are still arriving. If the screen looks perfectly healthy, add a timestamp for the last successful import.

> End the page with a link to the support note and the name of the person who can update it.`, 'We added the last successful import to our shipping screen.', '> Did it catch the Monday gap?', 'A unit beside each tile would have saved me a long night last week.'),
      article('editor','notes','Three lines for the next shift','The handover I want to receive at midnight.', `## What changed
The venue in Pune opened a second gate at nine. The ticket scan rate doubled.

## Who knows
Front desk and the evening manager have the temporary instructions.

## When to check
Look at the oldest unscanned ticket after the last train arrives. The night lead has the radio.`, 'We read these out loud on the shift call now.'),
    ],
  },
  {
    slug: 'type-and-place', name: 'Type & Place', icon: '✏️', cover: 'pencils',
    category: 'Arts and Creativity', topic: 'UX', tags: ['wayfinding', 'typography', 'design'],
    description: 'Type in the wild, from a handwritten sign on a lift to a checkout button on a phone.',
    rule: 'Give the viewing distance and the decision a reader needs to make.',
    announcement: ['Show us a detour', 'The next critique is about temporary signs. Bring the approach view as well as a close-up.'],
    chat: ['Is the lobby open for the walkthrough?', 'Side entrance only until the floor dries.', 'Taking the long route with a suitcase then.', 'Perfect. Try the lift from the lower landing too.'],
    posts: [
      thread('sketch','The arrow was right. The sign was late.','We stood in the lobby for half an hour watching visitors turn around to read the directions. Moved the sign six steps toward the door and put the tape back in my bag.', 'Were they already looking at the stairs by the old position?', '> Yes. The lift disappears behind a column just there.'),
      thread('paper','A word we could cut','“Proceed to payment” became “Pay”. The button finally fits in the narrow layout and the translation team has room to breathe.', 'Does it charge the card right away?', '> Yes, it’s the final step.'),
      thread('paint','Color proof on a very grey day','The paint sample I loved under a desk lamp looks purple in the north stairwell. Back to the sample pots.', 'Keep one on the door until sunset.'),
      thread('design','I took the prototype to the queue','We had spent a week debating where to put the booking number. In the studio everyone had two free hands and a bright screen. At the counter people were holding coats, a child or two cups of coffee. Some had taken screenshots to save data.\n\nWe moved the number to the first screen, above the fold, and gave it enough space to read upside down. The person across the counter uses it just as often as the person holding the phone.', 'This is why I bring a tote bag to walkthroughs.', 'We started testing with a screenshot in the photo gallery. The share controls cover the bottom row.'),
      thread('layout','Our new error message comes with an example','The date field now shows “Try 14 May 2027” under the input. Five people sailed through the second attempt today.', 'Can the field also accept slashes?', '> It can. We kept the example because the order varies by region.'),
    ],
    talks: [
      thread('desk','Where does a wayfinding test actually start?', 'We’ve been starting at the entrance desk. A visitor today said the confusing part was getting from the bus stop to the right door.', 'Start at the last place they knew they were on track.', 'We send a volunteer the appointment email and meet them outside. Watch what they read twice.', '> I just checked ours. The building has two names in the same email.', 'Repeat it after dark. Half our landmarks vanish.'),
      thread('pencils','How do you critique a sketch before it turns into a vote?', 'We put three layouts on the wall and came away with a favorite color. I needed to know whether the order made sense.', 'Try greyscale and give everyone one thing to find.', 'Show one at a time. People start comparing tiny details when there are three.'),
      thread('', 'Would you name the button after the destination or the action?', 'The button takes you to a review page before anything is sent. “Submit” makes people nervous.', 'Review application. I want to know I still have a chance to fix the spelling.', '> That also fits in our smallest translation.'),
    ],
    articles: [
      article('layout','guide','Walk the route before you redraw the map','A simple observation exercise for a building with several entrances.', `## Collect the invitation
Print the same appointment email a visitor receives. Circle every place name. Compare them to the words above the entrance and the labels inside the lift. We found three names for the same hall.

## Mark moments of doubt
Walk a few steps behind a volunteer with their permission. Put a dot on a rough plan when they slow down, check the phone or turn back. Wait until the end to ask what happened.

## Move one sign
Use a paper copy and removable tape where the building allows it. Place the arrow before the point where a turn becomes hard to reverse. Walk again from both directions.

> Stand where the visitor stands. A desk can hide half a sign from a seated person.

## Return after closing
Check which entrance is still open. A perfect daytime route sent our evening class to a locked gate.`, 'Our evening entrance has a different street address. Updating the invitation today.'),
      article('type','perspective','In defense of the boring button','A label has a very short working life.', `For two seconds a person wants to know what will happen to the form they just spent twenty minutes filling in.

I used to spend most of my time on the welcome screen. The best hour I spent this week was getting permission to rename the last button “Review before sending”.`, 'I’d like this printed above the copy desk.'),
    ],
  },
  {
    slug: 'long-way-home', name: 'Long Way Home', icon: '🚆', cover: 'hills',
    category: 'Travel', topic: 'Culture', tags: ['rail', 'walking', 'maps'],
    description: 'Walks that begin and end on public transport. Field notes on benches, ticket windows, short cuts and very long lunches.',
    rule: 'Date your route notes and describe steps or barriers you encountered.',
    announcement: ['Sunday survey pairs', 'One person follows the map and one takes notes. Meet under the station clock with a pencil and a return ticket.'],
    chat: ['Anyone on the early train?', 'Third coach from the front, green backpack.', 'The ticket machine has a queue. I’ll get the next one.', 'We’ll sketch the station while we wait.'],
    posts: [
      thread('platform','I missed a train by a staircase','I gave myself eight minutes to change trains at Dadar. The lift is at the far end of the platform and I had a bike with me. Adding a note for the next person who tries it.', 'Which carriage gets you closest?', '> Front on the outward journey. The train reverses at the junction.', 'Please draw that on the station sketch.'),
      thread('rail','A path the color of tea','Took the woodland loop after the rain. All the leaves were stuck to the soles of my boots by the time I got back.', 'Those are the best walks for finding mushrooms.'),
      thread('road','Lunch with a view','Packed two sandwiches for a five-hour walk. Ate both at the first lake.', 'That lake would have done it for me too.'),
      thread('trail','The shortest mile on our map took the longest','The first bend had a stile. Then a gate with a catch you had to lift with both hands. Then a little stream where the stones were too far apart for my niece.\n\nOn the walk back we tried the service road. It was longer and the hedges hid most of the view. We talked the whole way, side by side. She chose that route for the map and drew the stream in the margin as an optional adventure.', 'Side by side is a lovely thing to mark on a route.', '> We drew two little footprints next to each other.'),
      thread('hills','Last bus from the valley','The driver waited while a sheep considered its options. A very good end to the weekend.', 'I think I know that sheep.'),
    ],
    talks: [
      thread('map','What belongs on a useful station sketch?', 'I want a pocket map for a group carrying bikes and pushchairs. The official one has every shop but leaves out the long ramp.', 'Mark the head and tail of the train with the direction of travel.', 'Include a meeting point that works if your phone is flat.', '> We agreed on the clock until we found three clocks.', 'Draw the road outside the accessible entrance. It’s on another level here.'),
      thread('walk','Are you sharing exact locations for wildlife walks?', 'A small herd appeared on our normal loop. I’d like people to enjoy the walk without crowding the spot.', 'I share the public trail and leave out where the animals were.', 'A seasonal note is plenty. It makes the sighting feel like a gift.'),
      thread('', 'How much spare time do you leave for the train home?', 'I’m planning my first group walk and I’m used to racing the clock alone.', 'Plan for the train before the last one. Then you have room for cake.', '> Cake is now an official stop.'),
    ],
    articles: [
      article('train','guide','Sketch a station change for a friend','A pocket map for the awkward part between two train rides.', `## Arrive like a passenger
Start inside the carriage. Note which end faces the exit and what you can see through the door. A platform number can change, so draw a recognizable roof or a clock as a second cue.

## Trace both routes
Walk the stairs and then the step-free route if both are open. Mark the lift on each level. Put the crossing point on the drawing even if it means folding the page out.

## Time the slow journey
Record when the doors open and when you reach the next platform. Include the wait for the lift. Write the date and the time of day beside the result.

## Hand it over
Give the map to someone who has never changed here. Ask them to circle the first place they looked up for help. On our first draft that was the back of a ticket office we had left off entirely.`, 'We marked the quiet waiting room on ours as well.'),
      article('map','notes','A legend for a hand-drawn walk','Four marks the children in our group can draw and read.', `A pair of dots means we can walk side by side. A short ladder marks steps. A cup is a place where we stopped for water.

The star is personal. Everyone adds one at the place they want to visit again.`, 'My nephew put his star on the bakery. Fair.'),
    ],
  },
  {
    slug: 'pencil-margins', name: 'Pencil Margins', icon: '📚', cover: 'stacks',
    category: 'Books and Literature', topic: 'Thinking', tags: ['reading', 'libraries', 'essays'],
    description: 'A lunch break reading club. We read one essay slowly and pass around the questions we wrote in the margins.',
    rule: 'Mark spoilers and credit the edition when you quote a passage.',
    announcement: ['Bring a first page', 'This month we’re reading openings aloud. Cover the title and let us guess what kind of book we’re holding.'],
    chat: ['Library room B is booked for noon.', 'I can only stay for the opening page.', 'Perfect. Will you read it for us?', 'Gladly. Saving the title until the end.'],
    posts: [
      thread('notebook','I tried writing only questions in the margin','My old notes were a second, smaller copy of the book. This time I left one question at the end of each chapter. Two weeks later I can still remember what bothered me.', 'Do you answer them before moving on?', '> Only if I can do it without looking back.', 'I leave a blank line for the second reading.'),
      thread('reading','A bookmark from 1998','It’s a bus ticket. The fare was the price of a toffee at the corner shop today.', 'The lost bookmark drawer deserves an exhibition.'),
      thread('book','Thirty pages before breakfast','Moved the book to the table where I leave my phone to charge. I’m halfway through a novel I’ve been renewing since July.', 'Moving the charger is a clever twist.'),
      thread('shelves','The shelf that nobody could reach','We used to put staff picks on the highest shelf by the entrance. They looked beautiful from the desk. They came back to us at the end of every month with the bookmarks exactly where we left them.\n\nDuring the renovation we moved them to a trolley while someone painted the wall. By lunch the trolley was half empty. The wall is dry now. The trolley is staying.', 'Our mobile library uses shallow crates for the same reason.', '> Do the spines face up or out?', 'Please put wheels on the poetry shelf too.'),
      thread('page','A very small reading club','Three people, one short essay, twelve minutes left on the parking meter. Best conversation of my week.', 'What was the opening question?', '> Which sentence would you take out?'),
    ],
    talks: [
      thread('books','Which notes are still useful a year later?', 'Most of my highlights are mysterious by the time I need them. Has anyone found a way to leave enough context without spending the evening copying passages?', 'I write the name of the project that made me stop.', 'A page number and a disagreement. I can reconstruct the rest.', '> The disagreement part is doing a lot of work there.', 'I keep five index cards in the back. The limit helps me choose.'),
      thread('stacks','How do you choose a book for people who read at different speeds?', 'Long novels leave half of us apologizing. I’d love to keep the group together.', 'Short stories with an optional second story by the same author.', 'We read the first page together and give everyone a month to finish.'),
      thread('', 'What makes a translation feel right to you?', 'Two English translations of the same Tamil novel landed on the returns desk. I keep switching between them at the dialogue.', 'Read it aloud. One of the voices will usually feel easier to inhabit.', '> Trying this at lunch with a friend who speaks both languages.'),
    ],
    articles: [
      article('notebook','synthesis','A reading note you can use next year','Three ways our reading group found its way back into a book.', `## Keep the address
Write the title, the translator if there is one, and the chapter. A page number by itself won’t help the person who borrows a different edition.

## Give the note a job
On the next line, name the conversation that made you pause. One of my cards says “for the meeting about the returns desk”. I knew immediately why I wanted a paragraph about silent public spaces.

## Leave a question open
Write a question short enough to fit along the bottom edge of the card. Put it where you can find it before the next meeting. When you return, answer it without opening the book.

> If you disagree with your earlier self, keep both answers. That is usually the start of the interesting conversation.`, 'Saving both answers made a surprising difference when I reread my childhood favorite.'),
      article('page','perspective','A case for reading the acknowledgments first','The people behind a book are often my way into it.', `I found my favorite essayist in the last paragraph of somebody else’s acknowledgments. The author thanked her for an argument on a ferry.

I wanted to hear the other side. The library had two of her books. I checked out both.`, 'Following footnotes has filled an entire shelf at my house.'),
    ],
  },
  {
    slug: 'room-tone', name: 'Room Tone', icon: '🎙️', cover: 'sound',
    category: 'Arts and Creativity', topic: 'Technology', tags: ['field recording', 'radio', 'editing'],
    description: 'Field recordings, radio interviews and the sounds between sentences. A listening room for people who carry spare batteries.',
    rule: 'Get permission before recording people and describe what listeners should listen for.',
    announcement: ['One minute of morning', 'Listen from the same window for a minute before breakfast. Bring a list of sounds in the order you noticed them.'],
    chat: ['Who has the short mic stand?', 'It’s under the console with the blue tape.', 'Thanks. The guest is bringing a guitar.', 'I’ll put a second chair in the booth.'],
    posts: [
      thread('mic','The fridge has a speaking part','I edited a kitchen interview this morning. The fridge switches off halfway through a sentence and every cut after that sounds like someone opening a door.', 'Do you have a quiet bit from both sides of the switch?', '> Found eight seconds while we were waiting for the tea.', 'I mark appliance changes on the paper log now.'),
      thread('guitar','One chair, one guitar, one squeak','We changed the chair. The squeak was coming from the player’s left shoe.', 'That shoe deserves a credit.'),
      thread('vinyl','The record sleeve had a shopping list inside','Eggs, cloth tape, batteries, lemons. I think I bought a record from another radio producer.', 'Cloth tape gives it away.'),
      thread('ferry','Learning the route by ear','I walked from the ferry jetty in Fort Kochi to the studio with the recorder running inside my bag. The little wheels on the suitcase ahead of me made a perfect timeline. Tiles, a hollow rumble over the footbridge, then a pause while we both waited for the lift.\n\nBack at the desk I could tell exactly where I was until the last turn. That was the bit I had always described to visitors as “obvious”. I’m rewriting the directions.', 'Would love a map with the sounds marked along it.', '> I’m drawing one with the walking group on Saturday.'),
      thread('gig','The nicest moment of last night’s show','Right after the encore, everyone folding their chairs in different rhythms. Wish we’d left the room microphones on.', 'I was by the exit. It sounded like applause starting again.'),
    ],
    talks: [
      thread('studio','When do you collect room tone during an interview?', 'Thirty quiet seconds at the end worked until a fridge changed state. How do you capture the room without making the guest self-conscious?', 'I ask for a pause while I check the levels at the beginning.', 'Record a little after each break. The room changes when the audience arrives.', '> The break is a good cue. I already write down the time there.', 'Leave the mic in position until everyone is ready to go.'),
      thread('record','How do you label a sound you can’t identify?', 'There’s a soft metallic tick in the morning market recording. I keep searching under “bicycle” and coming up empty.', 'Use the texture and the place. I’d try “metal single tick market near gate”.', 'Put a question mark beside your guess so nobody takes it as fact.'),
      thread('', 'What do you listen on for the final pass?', 'The voice feels clear at the desk and faint in the kitchen.', 'A tiny mono speaker while the kettle runs.', '> The kettle test just exposed a whole missing word.'),
    ],
    articles: [
      article('headphones','guide','Keep the room in the interview','A field checklist for gathering the gaps you will need at the edit desk.', `## Listen before you unpack
Stand next to the guest’s chair for a minute. Listen for anything that starts and stops. Ask about appliances before moving a chair or closing a door.

## Make the pause ordinary
Tell the guest why you need a few quiet seconds. Keep the chairs occupied and the microphone where it will be during the conversation. Record with the same settings.

## Log changes
When the room changes, note the time and the cause if you know it. Our kitchen log now reads “fridge stopped, 11:08”. Take another pause at a natural break.

## Check one join
At the desk, put two sentences together and listen with your eyes closed. If you can hear the room jump, try a short section from the matching pause. Keep a copy of the original conversation intact.`, 'Keeping the chairs occupied fixed the hollow sound in our hall.', '> Coats on the backs of the chairs made a difference here too.'),
      article('mic','notes','Dawn through an open window','A listening exercise for the first minute of the day.', `The first thing was the milk van. Then the faraway train. Then the clicking of a spoon against the side of a glass in the apartment above.

I only heard the birds when the van turned the corner.`, 'I did this at dusk and got a very different list.'),
    ],
  },
  {
    slug: 'repair-bench', name: 'Repair Bench', icon: '🪑', cover: 'wood',
    category: 'Community', topic: 'Learning', tags: ['repair', 'woodwork', 'tool library'],
    description: 'Small furniture repairs, tool lending and the stories hiding under old paint. Saturday open bench in the community hall.',
    rule: 'Show existing damage and ask the owner before making a permanent change.',
    announcement: ['Open bench sign-ups', 'Bring one drawer or a photo of the piece. We have room for four repairs and a table for observing.'],
    chat: ['Is the long bench free this evening?', 'Yes, after the drawer class.', 'I’ll bring the map cabinet then.', 'Leave the drawers in order this time please!'],
    posts: [
      thread('workshop','Six identical drawers, six different homes','I pulled every drawer from a map cabinet to clean it. They looked interchangeable. Three hours later I had discovered the exact order in which they belonged.', 'I draw a triangle across the backs in pencil before I start.', '> A triangle would have saved my afternoon.'),
      thread('armchair','Found a tiny blue button under the cushion','The owner recognized it from a school cardigan she wore fifty years ago. We put it in a paper envelope inside the chair.', 'My nani hid spare keys in the lining.'),
      thread('', 'Tool library mystery solved', 'Our most borrowed item is a little folding rule. Turns out three people take it to the flea market every weekend.', 'Can we get another for the Tuesday market?'),
      thread('home','The table finally went home','For a month we had a dining table in the middle of the workshop. Every class moved around it. People ate sandwiches there, drew plans on the paper covering and left mugs on the corners.\n\nYesterday the owner came to collect it. She asked if she could keep the paper. There were seventeen little sketches of her table on it, each one from a different angle.', 'Please tell me someone took a picture of the paper.', '> We made a copy for the workshop wall.'),
      thread('interior','A small change to the lending desk','The return tray now has an outline of everything that goes in the box. We caught two missing pencils before lunch.', 'A shadow board you can carry home. Nice.'),
    ],
    talks: [
      thread('wood','How do you document a repair before taking things apart?', 'I need a system simple enough to remember when the Saturday class is already waiting outside.', 'One wide photo, one detail and a scrap of tape with the job number.', 'Use a separate tray for each side. Write left and right from the user’s view.', '> Our two volunteers have been using opposite views. That explains a lot.', 'I make a voice note for the odd bits that don’t show up in photos.'),
      thread('deskwork','Should a repair be visible?', 'One owner asked us to leave a contrasting patch on a desk. Another wanted the same patch hidden under the finish.', 'I show both samples first. The owner lives with it every day.', 'My favorite repair is a little square of pale wood where a lamp used to sit.'),
      thread('', 'Which tool gets its own checkout card?', 'A box with forty small pieces is slowing the queue down. I’m considering lending it as smaller kits.', 'Split by job. People borrow a drawer kit or a picture hanging kit.', '> We can test that with two spare tins.'),
    ],
    articles: [
      article('workshop','guide','A five-minute intake for the repair table','A paper trail for the next volunteer who picks up a half-finished job.', `## Start with permission
Ask the owner what they want to keep. A faded mark may be the whole reason they brought the piece in. Write their answer at the top of the job card.

## Photograph the order
Take a wide view and one close view of the awkward part. Place a slip of paper with the job number in both photos. Mark the front and the left side from the position of the person using the piece.

## Keep the pieces together
Give each drawer a number on removable tape. Put small loose parts in labeled envelopes and keep them in a tray with the card.

> Before packing up, ask a second volunteer to tell you what belongs where. Anything they have to guess goes on the card.`, 'We started using pencil sketches when the camera is busy.'),
      article('armchair','freeform','Things returned with a chair','A running inventory from the Saturday bench.', `A blue button. A theatre ticket folded into quarters. A wooden bead. Two letters from a word game, both vowels.

All four owners wanted their finds back. We now keep little paper envelopes beside the receipt book.`, 'The vowels explain a family argument somewhere.'),
    ],
  },
  {
    slug: 'across-the-clock', name: 'Across the Clock', icon: '🌏', cover: 'team',
    category: 'Business', topic: 'Work & Culture', tags: ['remote work', 'handoffs', 'teams'], private: true,
    description: 'A private notebook for distributed crews. We trade field-tested ways to hand off work across time zones without losing the plot.',
    rule: 'Change client names and leave internal links outside the group.',
    announcement: ['Handoff exchange', 'Post a short, anonymized shift note. Someone in a different time zone will try to pick up the work from it.'],
    chat: ['The edit is ready for the next shift.', 'Which cut do you want reviewed?', 'The one with the blue opening card. Ignore the older export.', 'Got it. Left two notes on the captions.'],
    posts: [
      thread('meeting','A handoff with a missing verb','My whole update said “Friday cut, sound mix, subtitles.” The next person thought I had finished all three. I had barely started the first.', 'We start each line with “done”, “waiting” or “please”.', '> Trying that on tonight’s export.'),
      thread('remote','My calendar has a sunset now','I shaded the hours when the other studio is closed. Suddenly I can see why a quick question takes a day.', 'I’ve done this for school pickup too.'),
      thread('notes','A quiet first five minutes','We started the call with everyone reading the brief. The person who rarely speaks found the missing delivery date before anyone unmuted.', 'Do you send it ahead too?', '> Yes, so people can translate it before the call.'),
      thread('groupwork','The meeting that became a letter','Our volunteer coordinator in Guwahati missed the weekly call three times because it fell during her shift. I wrote down what we decided and sent her a letter with two questions at the end.\n\nShe wrote back with a drawing of the venue. We had put the interview table in front of the only power socket. Now the letter goes out on Monday and the call only happens if the drawing changes.', 'The drawing is such a good way to get past a language gap.'),
      thread('office','Nobody booked the spare room','We kept a video room open all afternoon for questions. Two people used it to sit together quietly while they finished captions. Repeating tomorrow.', 'I’d join that for invoices.'),
    ],
    talks: [
      thread('table','How do you tell the next shift it’s safe to start?', 'Our notes describe the work well but leave the decision to release a little vague. What’s the smallest useful handoff?', 'Put the name of the person who can approve the cut beside the filename.', 'I add one thing to do if nobody replies before the deadline.', '> That would have saved us a second export yesterday.', 'Include the time zone every single time.'),
      thread('workspace','Which decisions deserve a live call?', 'I’m trying to protect the one hour we share across three studios.', 'Use it when the disagreement depends on tone. I can read a list of changes later.', 'Sometimes we just watch the cut together and listen to the room.'),
      thread('', 'How do you welcome a freelancer on a two-day job?', 'The full onboarding document takes longer than the first assignment.', 'Pair them with one person and give them one finished example.', '> A finished example is exactly what our folder is missing.'),
    ],
    articles: [
      article('notes','synthesis','A shift note someone can act on','The five details our volunteer editors ask for at the start of a shift.', `## Name the working copy
Describe the file and a visible detail in the opening frame. Two exports can share a name when a folder has been copied.

## Say what is ready
Start with a verb. “Checked the subtitles through the second interview” gives a precise place to resume. Leave a separate line for anything waiting on permission.

## Hand over a decision
Name the person who can approve the next step. Include the deadline with its time zone. Write down what to do if the decision is still pending at that hour.

> Read the note once as if you had just opened the project. If the first step is to call the previous shift, add the missing detail.`, 'The opening frame cue helped me catch an old export today.'),
      article('remote','perspective','The value of an empty video room','We set up a help desk and ended up with a shared desk.', `The first person joined to ask about a caption. The second came in to answer. Both stayed for an hour with microphones off.

We keep the room open on delivery days now. Sometimes a wave from another desk is enough.`, 'Joining for the next delivery. I have a mountain of receipts.'),
    ],
  },
];

// Independent posts shared outside the circles by people with related interests.
// Keep the author keys stable. Ages are minutes before the first seed.
export const fieldNotes = {
  'slow-frames': ['diya', 32, 'taxi', 'The yellow taxi was the easy part',
    'First week of drawing shopfronts in Kolkata. I spent twenty minutes getting the curve of the Ambassador right, looked up and realised I’d forgotten to leave any space for the shop.\n\nThe gentleman behind the counter turned the page sideways for me. “Ebar hobe.” And it did fit.',
    'Please keep the sideways page in the final book.', '> I’m thinking of a foldout so the taxi can stay exactly where it is.', 'I used to take the long way to college just to see those signs.'],
  'second-cup': ['aman', 97, 'filter', 'A steel tumbler after the last kilometre',
    'A friend from Chennai brought her coffee filter up to Chandigarh. I thought we’d spend Sunday comparing running times. Ended up at the kitchen counter learning to pour between the tumbler and the dabarah without losing half the coffee.',
    'Start low and practise with water. My first attempt painted the counter brown.', '> Wish you’d told me that yesterday 😂'],
  'tiny-plots': ['dhruv', 275, 'flowers', 'Marigolds by the kilo',
    'Helped a friend collect flowers before the college fest. By seven the market had already changed colour twice. We came back with enough orange for the stage and a very small bunch of white flowers for the security desk.',
    'Did you save the string from the garlands?', '> Yes, there’s a whole ball of it in the print room.'],
  'quiet-pager': ['ishaan', 1820, 'laptop', 'The most useful bug report came in Marathi',
    'A shop owner sent us a voice note while the receipt printer was still running. Halfway through she stopped talking and we heard it start up again. That second print was the bug.\n\nOur form had fields for browser, operating system and order number. There was nowhere to describe a sound. We called her back, asked what she pressed between the two sounds and tried the same thing on the spare counter. Reproduced it on the first go.',
    'Did you keep the voice note?', '> No, we asked her before writing down the steps and deleted the recording after the call.'],
  'type-and-place': ['zoya', 547, 'jaipur', 'A sign you can read from an auto',
    'In Jaipur I asked the driver how he knew where to turn. He pointed to the shape of the sign above a shop, then told me they’d changed the name twice. The outline has stayed exactly the same.',
    'That’s a great argument for drawing landmarks on the map.'],
  'long-way-home': ['vivek', 189, 'local', 'A small kindness on the Mumbai local',
    'I asked which side the platform would come on. Three people answered, one took my bag off the rack, and a fourth made sure I got down at the right station. Some mornings the entire compartment is on your team.',
    '“Agla station?” is how most of my train friendships begin.', 'Someone did this for my mum last week. She’s still talking about it.'],
  'pencil-margins': ['ananya', 6800, 'bookstall', 'A hundred rupees and a free recommendation',
    'I went looking for a secondhand dictionary. The bookseller asked which language I dream in and sent me home with a collection of short stories instead. The dictionary is on order.',
    'Which story did you start with?', '> The shortest one, on the bus back to Adyar. I read it twice.'],
  'room-tone': ['kavya', 46, 'kochi', 'A postcard from Kochi, in sound',
    'I promised my flatmate in Delhi a recording of the sea. What came through on the first take was a bicycle bell, the slap of rope against wood and a voice asking if I’d had breakfast.\n\nSent that one. She knew where I was before I told her.',
    'That breakfast question is the most accurate location tag.', '> She sent back thirty seconds of the metro doors and the chai stall outside her gate.'],
  'repair-bench': ['dev', 133, 'wood', 'Papa found the key',
    'Day three of restoring the writing desk. The missing brass key was taped under the drawer, right next to a note in my dad’s handwriting asking us to remember where we kept it.',
    'Frame the note.', '> He’s already written a second one.'],
  'across-the-clock': ['arun', 3380, 'goa', 'The window we kept coming back to',
    'Three mornings in Panjim, three interviews in different houses. Every time we started talking about home, someone brought up a window. A place to dry school shoes, pass a bowl to a neighbour, wait for a bus. I’m changing the opening shot.',
    'I hope you leave a few seconds of street sound before the first voice.'],
};
