/**
 * Every emoji the pickers offer, made by scripts/build-emoji.ts from
 * emojibase-data 18.0.0. Don't edit it here: change the script and run
 * `npm run emoji`.
 *
 * A line is an emoji, its names, the words it is also found by and, for the
 * newer ones, the version of Emoji it came in. ./emoji.ts reads them, and
 * ./emojiLoad.ts fetches this file when a picker first opens.
 *
 * Emojibase is MIT, copyright (c) Miles Johnson. The names and words are from
 * Unicode's CLDR, copyright (c) Unicode, Inc., under the Unicode License v3:
 * https://www.unicode.org/license.txt
 */

import type { Written } from './emoji.ts';

export const LIST: Written = {
	faces: `
😀|grinning face|cheerful cheery grin happy laugh nice smile smiling teeth
😃|grinning face with big eyes|awesome grin happy mouth open smile smiling teeth yay
😄|grinning face with smiling eyes;smile|eye grin happy laugh lol mouth open
😁|beaming face with smiling eyes;grin|eye grinning happy nice smile teeth
😆|grinning squinting face;laugh|closed eyes haha hahaha happy lol mouth open rofl smile smiling
😅|grinning face with sweat|cold dejected excited mouth nervous open smile smiling stress stressed relief phew
🤣|rolling on the floor laughing;rofl|crying face funny haha happy hehe hilarious joy laugh lmao lol roflmao tear
😂|face with tears of joy;laugh;laughing;lol;joy|crying feels funny haha happy hehe hilarious lmao rofl roflmao tear
🙂|slightly smiling face;smile|happy
🙃|upside-down face|hehe smile silly
🫠|melting face|disappear dissolve embarrassed haha heat hot liquid lol melt sarcasm sarcastic|14
🫫|cracking face|breaking crumbling masking resilience reveal tension transformation|18
😉|winking face|flirt heartbreaker sexy slide tease wink winks
😊|smiling face with smiling eyes;smile|blush eye glad satisfied
😇|smiling face with halo;angel|angelic angels blessed fairy fairytale fantasy happy innocent peaceful smile spirit tale
🥰|smiling face with hearts;love|3 adore crush heart ily romance smile you
😍|smiling face with heart-eyes|143 bae eye feels hearts ily kisses love romance romantic smile xoxo
🤩|star-struck;star struck|excited eyes face grinning smile starry eyed wow
😘|face blowing a kiss;kiss|adorbs bae flirt heart ily love lover miss muah mwah romantic smooch xoxo you
😗|kissing face|143 date dating flirt ily kiss love smooch smooches xoxo you
☺️|smiling face|happy outlined relaxed smile
😚|kissing face with closed eyes|143 bae blush date dating eye flirt ily kisses smooches xoxo
😙|kissing face with smiling eyes|143 closed date dating eye flirt ily kiss kisses love night smile
🥲|smiling face with tear|glad grateful happy joy pain proud relieved smile smiley touched|13
😋|face savouring food|delicious smile yum savoring eat full hungry savor smiling tasty um yummy
😛|face with tongue;tongue|awesome cool nice party stuck out sweet
😜|winking face with tongue|crazy epic eye funny joke loopy nutty party stuck out wacky weirdo wink yolo silly
🤪|zany face;crazy|eye eyes goofy large small
😝|squinting face with tongue|closed eye eyes gross horrible omg stuck out taste whatever yolo
🤑|money-mouth face|paid rich
🤗|smiling face with open hands;hug|hugging
🤭|face with hand over mouth|embarrassed giggle giggling oops realisation secret shock sudden surprise whoops realization
🫢|face with open eyes and hand over mouth|amazement awe disbelief embarrass gasp omg quiet scared shock surprise|14
🫣|face with peeking eye|captivated embarrass hide hiding peek peep scared shy stare|14
🤫|shushing face;secret;shush;quiet|shh
🤔|thinking face|chin consider hmm ponder pondering wondering
🫡|saluting face;salute|ok good luck ma am respect sir troops yes|14
🤐|zip-mouth face|keep quiet secret shut zipper
🤨|face with raised eyebrow|disapproval disbelief distrust emoji hmm mild sceptic sceptical scepticism surprise what skeptic skeptical skepticism
😐|neutral face|awkward blank deadpan expressionless fine jealous meh oh shade straight unamused unhappy unimpressed whatever
😑|expressionless face|awkward dead fine inexpressive jealous meh not oh omg straight uh unhappy unimpressed whatever blank
😶|face without mouth|awkward blank expressionless mouthless mute quiet secret silence silent speechless
🫥|dotted line face|depressed disappear hidden hide introvert invisible meh whatever wtv|14
😶‍🌫️|face in clouds|absent minded the fog head absentminded|13.1
😏|smirking face|boss dapper flirt homie kidding leer shade slick sly smirk smug snicker suave suspicious swag
😒|unamused face|bored fine jealous jel jelly pissed smh ugh uhh unhappy weird whatever side eye
🙄|face with rolling eyes;eye roll|eyeroll shade ugh whatever
😬|grimacing face;yikes;awkward|awk dentist grimace grinning smile smiling
😮‍💨|face exhaling|blow blowing exhale exhausted gasp groan relief sigh smiley smoke whisper whistle|13.1
🤥|lying face|liar lie pinocchio
🫨|shaking face|crazy daze earthquake omg panic shock surprise vibrate whoa wow|15
🙂‍↔️|head shaking horizontally|no shake|15.1
🙂‍↕️|head shaking vertically|nod yes|15.1
😌|relieved face|calm peace relief zen
😔|pensive face|awful bored dejected died disappointed losing lost sad sucks
😪|sleepy face|crying good night sad sleep sleeping tired
🤤|drooling face|
😴|sleeping face|bed bedtime good goodnight nap night sleep tired whatever yawn zzz
🫩|face with bags under eyes|bored exhausted fatigued late sleepy tired weary|16
😷|face with medical mask|cold dentist dermatologist doctor dr germs medicine poorly sick
🤒|face with thermometer;sick|ill
🤕|face with head-bandage|hurt injury ouch
🤢|nauseated face|gross nasty sick vomit
🤮|face vomiting;vomit|barf ew gross puke sick spew throw up
🤧|sneezing face|fever flu gesundheit sick sneeze
🥵|hot face|dying feverish heat panting red faced stroke sweating tongue
🥶|cold face|blue faced freezing frostbite icicles subzero teeth
🥴|woozy face|dizzy drunk eyes intoxicated mouth tipsy uneven wavy
😵|face with crossed-out eyes;dizzy|dead feels knocked sick tired
😵‍💫|face with spiral eyes|confused dizzy hypnotised omg smiley trouble whoa woah woozy hypnotized|13.1
🤯|exploding head;mind blown|explode mindblown no shocked way
🤠|cowboy hat face|cowgirl yeehaw
🥳|partying face;party;celebrate|bday birthday celebration excited happy hat hooray horn
🥸|disguised face|disguise eyebrow glasses incognito moustache mustache nose person spy tache tash|13
😎|smiling face with sunglasses;cool;sunglasses|awesome beach bright bro chilling rad relaxed shades slay smile style swag win
🤓|nerd face|brainy clever expert geek gifted glasses intelligent smart
🧐|face with monocle|classy fancy rich stuffy wealthy curious inspect
😕|confused face|befuddled confusing dunno frown hm meh not sad sorry sure
🫤|face with diagonal mouth|disappointed meh sceptical unsure confused confusion doubt doubtful frustrated frustration skeptical whatever wtv|14
😟|worried face|anxious butterflies nerves nervous sad stress stressed surprised worry
🙁|slightly frowning face|frown sad
☹️|frowning face|frown sad
😮|face with open mouth;wow;surprised|believe forgot omg shocked sympathy unbelievable unreal whoa woah you
😯|hushed face|epic omg stunned surprised whoa woah
😲|astonished face;shocked|cost no omg totally way
😳|flushed face;embarrassed|amazed awkward crazy dazed dead disbelief geez heat hot impressed jeez what wow
🫪|distorted face|anxiety bloated panic shocked surprised vulnerable|17
🥺|pleading face|begging big eyes mercy not please pretty puppy sad why
🥹|face holding back tears|admiration aww cry embarrassed feelings grateful gratitude joy please proud resist sad touched|14
😦|frowning face with open mouth|caught frown guard scared scary surprise what wow
😧|anguished face|forgot scared scary stressed surprise unhappy what wow
😨|fearful face;scared|afraid anxious blame fear worried
😰|anxious face with sweat|blue cold eek mouth nervous open rushed scared yikes
😥|sad but relieved face|anxious call close complicated disappointed not sweat time whew
😢|crying face;sad;cry|awful feels miss tear triste unhappy
😭|loudly crying face;sob;crying|bawling cry sad tear tears unhappy
😱|face screaming in fear;scream|epic fearful munch scared screamer shocked surprised woah shock
😖|confounded face|annoyed confused cringe distraught feels frustrated mad sad
😣|persevering face|concentrate concentration focus headache persevere
😞|disappointed face|awful blame dejected fail losing sad unhappy
😓|downcast face with sweat|close cold feels headache nervous sad scared yikes
😩|weary face|crying fail feels hungry mad nooo sad sleepy tired unhappy
😫|tired face|cost feels nap sad sneeze exhausted
🥱|yawning face|bedtime bored goodnight nap night sleep sleepy tired whatever yawn zzz|12
😤|face with steam from nose|anger angry feels frustration fume fuming furious fury mad triumph unhappy won huff
😡|enraged face;mad|anger angry feels maddening pouting rage red shade unhappy upset
😠|angry face|anger blame feels frustrated mad maddening rage shade unhappy upset
🤬|face with symbols on mouth|censor cursing cussing mad pissed swearing
😈|smiling face with horns|demon devil evil fairy fairytale fantasy purple shade smile tale
👿|angry face with horns|demon devil evil fairy fairytale fantasy imp mischievous purple shade tale
💀|skull;dead;lmao|body death face fairy fairytale i m monster tale yolo
☠️|skull and crossbones|bone dead death face monster
💩|pile of poo|bs comic doo dung face fml monster poop smelly smh stink stinks stinky turd
🤡|clown face|
👹|ogre|creature devil face fairy fairytale fantasy mask monster scary tale
👺|goblin|angry creature face fairy fairytale fantasy mask mean monster tale
👻|ghost|boo creature excited face fairy fairytale fantasy halloween haunting monster scary silly tale
👽|alien|creature extraterrestrial face fairy fairytale fantasy monster space tale ufo
👾|alien monster|creature extraterrestrial face fairy fairytale fantasy game gamer games pixelated space tale ufo
🤖|robot;bot|face monster
😺|grinning cat|animal face mouth open smile smiling
😸|grinning cat with smiling eyes|animal eye face grin smile
😹|cat with tears of joy|animal face laugh laughing lol tear
😻|smiling cat with heart-eyes|animal eye face love smile
😼|cat with wry smile|animal face ironic
😽|kissing cat|animal closed eye eyes face kiss
🙀|weary cat|animal face oh surprised
😿|crying cat|animal cry face sad tear
😾|pouting cat|animal face
🙈|see-no-evil monkey|embarrassed face forbidden forgot gesture hide omg prohibited scared secret smh watch
🙉|hear-no-evil monkey|animal ears face forbidden gesture listen not prohibited secret shh tmi
🙊|speak-no-evil monkey|animal face forbidden gesture not oops prohibited quiet secret stealth
💌|love letter|heart mail romance valentine
💘|heart with arrow|143 adorbs cupid date emotion ily love romance valentine
💝|heart with ribbon|143 anniversary emotion ily kisses valentine xoxo
💖|sparkling heart|143 emotion excited good ily kisses morning night sparkle xoxo
💗|growing heart|143 emotion excited heartpulse ily kisses muah mwah nervous pulse xoxo
💓|beating heart|143 cardio emotion heartbeat ily love pulsating pulse
💞|revolving hearts|143 adorbs anniversary emotion heart
💕|two hearts|143 anniversary date dating emotion heart ily kisses love loving xoxo
💟|heart decoration|143 emotion hearth purple white
❣️|heart exclamation|bang heavy mark punctuation
💔|broken heart|break crushed emotion heartbroken lonely sad
❤️‍🔥|heart on fire|burn love lust sacred|13.1
❤️‍🩹|mending heart|healthier improving recovering recuperating well|13.1
❤️|red heart;heart;love|emotion
🩷|pink heart|143 adorable cute emotion ily like love special sweet|15
🧡|orange heart|143
💛|yellow heart|143 cardiac emotion ily love
💚|green heart|143 emotion ily love romantic
💙|blue heart|143 emotion ily love romance
🩵|light blue heart|143 cute cyan emotion ily like love sky special teal|15
💜|purple heart|143 bestest emotion ily love
🤎|brown heart|143|12
🖤|black heart|evil wicked
🩶|grey heart|silver slate 143 emotion gray ily love special|15
🤍|white heart|143|12
💋|kiss mark|dating emotion heart kissing lips romance sexy
💯|hundred points;100;perfect|true a agree clearly definitely faithful fleek full keep point score truth yup
💢|anger symbol|angry comic mad upset
🫯|fight cloud|argument brawl debate disagreement ruckus wrestle|17
💥|collision|bomb boom collide comic explode
💫|dizzy|comic shining shooting star stars
💦|sweat droplets|comic drip droplet drops splashing squirt water wet work workout
💨|dashing away|cloud comic dash fart fast go gone gotta running smoke
🕳️|hole|
💬|speech balloon|bubble comic dialogue message sms talk text typing dialog
👁️‍🗨️|eye in speech bubble|balloon witness
🗨️|left speech bubble|balloon dialogue dialog
🗯️|right anger bubble|angry balloon mad
💭|thought balloon|bubble cartoon cloud comic daydream decisions dream idea invent invention realise think wonder realize thoughts
💤|ZZZ|comic good goodnight night sleep sleeping sleepy tired
`,
	people: `
👋|waving hand;wave;hello;hi;bye|cya g2g greetings gtg hey later outtie ttfn ttyl yo you
🤚|raised back of hand|backhand
🖐️|hand with fingers splayed|finger raised stop
✋|raised hand;stop;high five|5
🖖|vulcan salute|finger hand hands
🫱|rightwards hand|handshake hold reach right rightward shake|14
🫲|leftwards hand|handshake hold left leftward reach shake|14
🫳|palm down hand|dismiss drop dropped pick shoo up|14
🫴|palm up hand|beckon catch come hold know lift me offer tell|14
🫷|leftwards pushing hand|block five halt high hold leftward pause push refuse slap stop wait|15
🫸|rightwards pushing hand|block five halt high hold pause push refuse rightward slap stop wait|15
👌|OK hand;perfect|awesome bet dope fleek fosho got gotcha legit okay pinch rad sure sweet three
🤌|pinched fingers;chef's kiss|gesture hand hold huh interrogation patience relax sarcastic ugh what zip|13
🤏|pinching hand|amount bit fingers little small sort pinch tiny|12
✌️|victory hand;peace|v
🤞|crossed fingers;luck;good luck|cross finger hand hope
🫰|hand with index finger and thumb crossed|3 expensive heart love money snap|14
🤟|love-you gesture|ily fingers hand three
🤘|sign of the horns;rock on;metal|finger hand
🤙|call me hand|shaka hang loose
👈|backhand index pointing left|finger hand point
👉|backhand index pointing right|finger hand point
👆|backhand index pointing up|finger hand point
🖕|middle finger|hand
👇|backhand index pointing down|finger hand point
☝️|index pointing up|finger hand point this one
🫵|index pointing at the viewer|finger hand poke you point|14
👍|thumbs up;like;yes|1 good hand thumb agree
👎|thumbs down;dislike;no|1 bad good hand nope thumb
🫹|leftwards thumb sign|grip left neutral point that this|18
🫺|rightwards thumb sign|grip neutral point right that this|18
✊|raised fist|clenched hand punch solidarity
👊|oncoming fist;punch;fist bump|absolutely agree boom bro bruh clenched correct hand knuckle pound rock ttyl
🤛|left-facing fist|leftwards
🤜|right-facing fist|rightwards
👏|clapping hands;clap;applause|approval awesome congrats congratulations excited good great hand homie job nice prayed well yay
🙌|raising hands;hooray|celebration gesture hand woo hoo yay praise raised
🫶|heart hands|3 love you|14
👐|open hands|hand hug jazz swerve
🤲|palms up together|cupped dua hands pray prayer wish
🤝|handshake|agreement deal hand meeting shake agree
🙏|folded hands;pray;please;thanks|appreciate ask beg blessed bow cmon five gesture hand high thx
✍️|writing hand|write
💅|nail polish|bored care cosmetics done makeup manicure whatever
🤳|selfie|camera phone
💪|flexed biceps|arm beast bench bodybuilder bro curls flex gains gym jacked muscle press ripped strong weightlift
🦾|mechanical arm|accessibility prosthetic|12
🦿|mechanical leg|accessibility prosthetic|12
🦵|leg|bent foot kick knee limb
🦶|foot|ankle feet kick stomp
👂|ear|body ears hear hearing listen listening sound
🦻|ear with hearing aid|accessibility hard|12
👃|nose|body noses nosey odour smell smells odor
🧠|brain|intelligent smart
🫀|anatomical heart|beat cardiology heartbeat organ pulse red real|13
🫁|lungs|breath breathe exhalation inhalation lung organ respiration|13
🦷|tooth|dentist pearly teeth white
🦴|bone|bones dog skeleton wishbone
👀|eyes|body eye face googly look looking omg peep see seeing watching
👁️|eye|1 body one
👅|tongue|body lick slurp
👄|mouth|beauty body kiss kissing lips lipstick
🫦|biting lip|anxious bite fear flirt flirting kiss lipstick nervous sexy uncomfortable worried worry|14
👶|baby|babies children goo infant newborn pregnant young
🧒|child|bright eyed grandchild kid young younger
👦|boy|bright eyed child grandson kid son young younger
👧|girl|virgo bright eyed child daughter granddaughter kid young younger zodiac
🧑|person|adult
👱|person: blond hair|haired human
👨|man|adult bro
🧔|person: beard|bearded whiskers
🧔‍♂️|man: beard|bearded whiskers|13.1
🧔‍♀️|woman: beard|bearded whiskers|13.1
👨‍🦰|man: red hair|adult bro
👨‍🦱|man: curly hair|adult bro
👨‍🦳|man: white hair|adult bro
👨‍🦲|man: bald|adult bro
👩|woman|adult lady
👩‍🦰|woman: red hair|adult lady
🧑‍🦰|person: red hair|adult|12.1
👩‍🦱|woman: curly hair|adult lady
🧑‍🦱|person: curly hair|adult|12.1
👩‍🦳|woman: white hair|adult lady
🧑‍🦳|person: white hair|adult|12.1
👩‍🦲|woman: bald|adult lady
🧑‍🦲|person: bald|adult|12.1
👱‍♀️|woman: blond hair|haired blonde
👱‍♂️|man: blond hair|haired
🧓|older person|adult elderly grandparent old wise
👴|old man|adult bald elderly gramps grandfather grandpa wise
👵|old woman|adult elderly grandma grandmother granny lady wise
🙍|person frowning|annoyed disappointed disgruntled disturbed frown frustrated gesture irritated upset
🙍‍♂️|man frowning|annoyed disappointed disgruntled disturbed frown frustrated gesture irritated upset
🙍‍♀️|woman frowning|annoyed disappointed disgruntled disturbed frown frustrated gesture irritated upset
🙎|person pouting|disappointed downtrodden frown grimace scowl sulk upset whine
🙎‍♂️|man pouting|disappointed downtrodden frown grimace scowl sulk upset whine
🙎‍♀️|woman pouting|disappointed downtrodden frown grimace scowl sulk upset whine
🙅|person gesturing NO|forbidden gesture hand not prohibit
🙅‍♂️|man gesturing NO|forbidden gesture hand not prohibit
🙅‍♀️|woman gesturing NO|forbidden gesture hand not prohibit
🙆|person gesturing OK|exercise gesture hand omg
🙆‍♂️|man gesturing OK|exercise gesture hand omg
🙆‍♀️|woman gesturing OK|exercise gesture hand omg
💁|person tipping hand|fetch flick flip gossip sarcasm sarcastic sassy seriously whatever
💁‍♂️|man tipping hand|fetch flick flip gossip sarcasm sarcastic sassy seriously whatever
💁‍♀️|woman tipping hand|fetch flick flip gossip sarcasm sarcastic sassy seriously whatever
🙋|person raising hand|gesture here know me pick question raise
🙋‍♂️|man raising hand|gesture here know me pick question raise
🙋‍♀️|woman raising hand|gesture here know me pick question raise
🧏|deaf person|accessibility ear gesture hear|12
🧏‍♂️|deaf man|accessibility ear gesture hear|12
🧏‍♀️|deaf woman|accessibility ear gesture hear|12
🙇|person bowing;bow|apology ask beg favour forgive gesture meditate meditation pity regret sorry favor
🙇‍♂️|man bowing|apology ask beg bow favour forgive gesture meditate meditation pity regret sorry favor
🙇‍♀️|woman bowing|apology ask beg bow favour forgive gesture meditate meditation pity regret sorry favor
🤦|person facepalming;facepalm|again bewilder disbelief exasperation no not oh omg shock smh
🤦‍♂️|man facepalming|again bewilder disbelief exasperation facepalm no not oh omg shock smh
🤦‍♀️|woman facepalming|again bewilder disbelief exasperation facepalm no not oh omg shock smh
🤷|person shrugging;shrug;dunno|doubt guess idk ignorance indifference knows maybe whatever who
🤷‍♂️|man shrugging|doubt dunno guess idk ignorance indifference knows maybe shrug whatever who
🤷‍♀️|woman shrugging|doubt dunno guess idk ignorance indifference knows maybe shrug whatever who
🧑‍⚕️|health worker|doctor healthcare nurse therapist|12.1
👨‍⚕️|man health worker|doctor healthcare nurse therapist
👩‍⚕️|woman health worker|doctor healthcare nurse therapist
🧑‍🎓|student|graduate|12.1
👨‍🎓|man student|graduate
👩‍🎓|woman student|graduate
🧑‍🏫|teacher|instructor lecturer professor|12.1
👨‍🏫|man teacher|instructor lecturer professor
👩‍🏫|woman teacher|instructor lecturer professor
🧑‍⚖️|judge|law justice scales|12.1
👨‍⚖️|man judge|justice law scales
👩‍⚖️|woman judge|justice law scales
🧑‍🌾|farmer|gardener rancher|12.1
👨‍🌾|man farmer|gardener rancher
👩‍🌾|woman farmer|gardener rancher
🧑‍🍳|cook|chef|12.1
👨‍🍳|man cook|chef
👩‍🍳|woman cook|chef
🧑‍🔧|mechanic|electrician plumber tradesperson|12.1
👨‍🔧|man mechanic|electrician plumber tradesperson
👩‍🔧|woman mechanic|electrician plumber tradesperson
🧑‍🏭|factory worker|assembly industrial|12.1
👨‍🏭|man factory worker|assembly industrial
👩‍🏭|woman factory worker|assembly industrial
🧑‍💼|office worker|architect business manager white collar|12.1
👨‍💼|man office worker|architect business manager white collar
👩‍💼|woman office worker|architect business manager white collar
🧑‍🔬|scientist|biologist chemist engineer mathematician physicist|12.1
👨‍🔬|man scientist|biologist chemist engineer mathematician physicist
👩‍🔬|woman scientist|biologist chemist engineer mathematician physicist
🧑‍💻|technologist|coder computer developer inventor software|12.1
👨‍💻|man technologist|coder computer developer inventor software
👩‍💻|woman technologist|coder computer developer inventor software
🧑‍🎤|singer|actor entertainer rock rockstar star|12.1
👨‍🎤|man singer|actor entertainer rock rockstar star
👩‍🎤|woman singer|actor entertainer rock rockstar star
🧑‍🎨|artist|palette|12.1
👨‍🎨|man artist|palette
👩‍🎨|woman artist|palette
🧑‍✈️|pilot|plane|12.1
👨‍✈️|man pilot|plane
👩‍✈️|woman pilot|plane
🧑‍🚀|astronaut|rocket space|12.1
👨‍🚀|man astronaut|rocket space
👩‍🚀|woman astronaut|rocket space
🧑‍🚒|firefighter|fire engine truck firetruck|12.1
👨‍🚒|man firefighter|fire truck firetruck
👩‍🚒|woman firefighter|fire truck firetruck
👮|police officer|apprehend arrest citation cop law over pulled undercover
👮‍♂️|man police officer|apprehend arrest citation cop law over pulled undercover
👮‍♀️|woman police officer|apprehend arrest citation cop law over pulled undercover
🕵️|detective|sleuth spy
🕵️‍♂️|man detective|sleuth spy
🕵️‍♀️|woman detective|sleuth spy
💂|guard|buckingham helmet london palace
💂‍♂️|man guard|buckingham helmet london palace
💂‍♀️|woman guard|buckingham helmet london palace
🥷|ninja|assassin fight fighter hidden person secret skills sly soldier stealth war|13
👷|construction worker|build fix hard hat man person rebuild remodel repair work hardhat
👷‍♂️|man construction worker|build fix hard hat rebuild remodel repair work hardhat
👷‍♀️|woman construction worker|build fix hard hat man rebuild remodel repair work hardhat
🫅|person with crown|monarch noble regal royal royalty|14
🤴|prince|crown fairy fairytale fantasy king royal royalty tale
👸|princess|crown fairy fairytale fantasy queen royal royalty tale
👳|person wearing turban|
👳‍♂️|man wearing turban|
👳‍♀️|woman wearing turban|
👲|person with skullcap|chinese cap gua guapi hat mao pi
🧕|woman with headscarf|bandana head hijab kerchief mantilla tichel
🤵|person in tuxedo|groom tux formal wedding
🤵‍♂️|man in tuxedo|tux formal groom wedding|13
🤵‍♀️|woman in tuxedo|tux formal wedding|13
👰|person with veil|wedding
👰‍♂️|man with veil|wedding|13
👰‍♀️|woman with veil|bride wedding|13
🤰|pregnant woman|
🫃|pregnant man|belly bloated full overeat|14
🫄|pregnant person|belly bloated full overeat stuffed|14
🤱|breast-feeding|baby mom mother nursing woman
👩‍🍼|woman feeding baby|feed mom mother nanny newborn nursing|13
👨‍🍼|man feeding baby|dad father feed nanny newborn nursing|13
🧑‍🍼|person feeding baby|feed nanny newborn nursing parent|13
👼|baby angel|church face fairy fairytale fantasy tale
🎅|Santa Claus|christmas celebration fairy fantasy father holiday merry tale xmas
🤶|Mrs Claus|christmas celebration mother fairy fantasy holiday merry santa tale xmas
🧑‍🎄|Mx Claus|christmas celebration fairy fantasy holiday merry santa tale xmas|13
🦸|superhero|good hero superpower
🦸‍♂️|man superhero|good hero superpower
🦸‍♀️|woman superhero|good hero heroine superpower
🦹|supervillain|bad criminal evil superpower villain
🦹‍♂️|man supervillain|bad criminal evil superpower villain
🦹‍♀️|woman supervillain|bad criminal evil superpower villain
🧙|mage|fantasy magic play sorcerer sorceress sorcery spell summon witch wizard
🧙‍♂️|man mage|fantasy magic play sorcerer sorceress sorcery spell summon witch wizard
🧙‍♀️|woman mage|fantasy magic play sorcerer sorceress sorcery spell summon witch wizard
🧚|fairy|fairytale fantasy myth person pixie tale wings
🧚‍♂️|man fairy|oberon puck fairytale fantasy myth person pixie tale wings
🧚‍♀️|woman fairy|titania fairytale fantasy myth person pixie tale wings
🧛|vampire|dracula blood fangs halloween scary supernatural teeth undead
🧛‍♂️|man vampire|blood fangs halloween scary supernatural teeth undead
🧛‍♀️|woman vampire|blood fangs halloween scary supernatural teeth undead
🧜|merperson|creature fairytale folklore ocean sea siren trident
🧜‍♂️|merman|neptune poseidon triton creature fairytale folklore ocean sea siren trident
🧜‍♀️|mermaid|creature fairytale folklore merwoman ocean sea siren trident
🧝|elf|elves enchantment fantasy folklore magic magical myth
🧝‍♂️|man elf|elves enchantment fantasy folklore magic magical myth
🧝‍♀️|woman elf|elves enchantment fantasy folklore magic magical myth
🧞|genie|djinn fantasy jinn lamp myth rub wishes
🧞‍♂️|man genie|djinn fantasy jinn lamp myth rub wishes
🧞‍♀️|woman genie|djinn fantasy jinn lamp myth rub wishes
🧟|zombie|apocalypse dead halloween horror scary undead walking
🧟‍♂️|man zombie|apocalypse dead halloween horror scary undead walking
🧟‍♀️|woman zombie|apocalypse dead halloween horror scary undead walking
🧌|troll|fairy fantasy monster tale trolling|14
🫈|hairy creature|bigfoot cryptid forest giant sasquatch woodwose yeti|17
💆|person getting massage|face headache relax relaxing salon soothe spa tension therapy treatment
💆‍♂️|man getting massage|face headache relax relaxing salon soothe spa tension therapy treatment
💆‍♀️|woman getting massage|face headache relax relaxing salon soothe spa tension therapy treatment
💇|person getting haircut|barber beauty chop cosmetology cut groom hair parlour shears style parlor
💇‍♂️|man getting haircut|barber beauty chop cosmetology cut groom hair parlour person shears style parlor
💇‍♀️|woman getting haircut|barber beauty chop cosmetology cut groom hair parlour person shears style parlor
🚶|person walking|amble gait hike man pace pedestrian stride stroll walk
🚶‍♂️|man walking|amble gait hike pace pedestrian stride stroll walk
🚶‍♀️|woman walking|amble gait hike man pace pedestrian stride stroll walk
🚶‍➡️|person walking: facing right|amble gait hike man pace pedestrian stride stroll walk|15.1
🚶‍♀️‍➡️|woman walking: facing right|amble gait hike man pace pedestrian stride stroll walk|15.1
🚶‍♂️‍➡️|man walking: facing right|amble gait hike pace pedestrian stride stroll walk|15.1
🧍|person standing|stand|12
🧍‍♂️|man standing|stand|12
🧍‍♀️|woman standing|stand|12
🧎|person kneeling|kneel knees|12
🧎‍♂️|man kneeling|kneel knees|12
🧎‍♀️|woman kneeling|kneel knees|12
🧎‍➡️|person kneeling: facing right|kneel knees|15.1
🧎‍♀️‍➡️|woman kneeling: facing right|kneel knees|15.1
🧎‍♂️‍➡️|man kneeling: facing right|kneel knees|15.1
🧑‍🦯|person with guide cane|accessibility blind white probing|12.1
🧑‍🦯‍➡️|person with guide cane: facing right|accessibility blind white probing|15.1
👨‍🦯|man with guide cane|accessibility blind white probing|12
👨‍🦯‍➡️|man with guide cane: facing right|accessibility blind white probing|15.1
👩‍🦯|woman with guide cane|accessibility blind white probing|12
👩‍🦯‍➡️|woman with guide cane: facing right|accessibility blind white probing|15.1
🧑‍🦼|person in powered wheelchair|accessibility motorised motorized|12.1
🧑‍🦼‍➡️|person in powered wheelchair: facing right|accessibility motorised motorized|15.1
👨‍🦼|man in powered wheelchair|accessibility motorized|12
👨‍🦼‍➡️|man in powered wheelchair: facing right|accessibility motorized|15.1
👩‍🦼|woman in powered wheelchair|accessibility motorized|12
👩‍🦼‍➡️|woman in powered wheelchair: facing right|accessibility motorized|15.1
🧑‍🦽|person in manual wheelchair|accessibility|12.1
🧑‍🦽‍➡️|person in manual wheelchair: facing right|accessibility|15.1
👨‍🦽|man in manual wheelchair|accessibility|12
👨‍🦽‍➡️|man in manual wheelchair: facing right|accessibility|15.1
👩‍🦽|woman in manual wheelchair|accessibility|12
👩‍🦽‍➡️|woman in manual wheelchair: facing right|accessibility|15.1
🏃|person running|fast hurry marathon move quick race racing run rush speed
🏃‍♂️|man running|fast hurry marathon move quick race racing run rush speed
🏃‍♀️|woman running|fast hurry marathon move quick race racing run rush speed
🏃‍➡️|person running: facing right|fast hurry marathon move quick race racing run rush speed|15.1
🏃‍♀️‍➡️|woman running: facing right|fast hurry marathon move quick race racing run rush speed|15.1
🏃‍♂️‍➡️|man running: facing right|fast hurry marathon move quick race racing run rush speed|15.1
🧑‍🩰|ballet dancer||17
💃|woman dancing;dance|dancer elegant festive flair flamenco groove let s salsa tango
🕺|man dancing|dance dancer disco elegant festive flair flamenco groove let s salsa tango
🕴️|person in suit levitating|business
👯|people with bunny ears|bestie bff counterpart dancer double ear identical pair party partying soulmate twin twinsies
👯‍♂️|men with bunny ears|bestie bff counterpart dancer double ear identical pair party partying people soulmate twin twinsies
👯‍♀️|women with bunny ears|bestie bff counterpart dancer double ear identical pair party partying people soulmate twin twinsies
🧖|person in steamy room|day luxurious pamper relax sauna spa steam bath unwind steambath
🧖‍♂️|man in steamy room|day luxurious pamper relax sauna spa steam bath unwind steambath
🧖‍♀️|woman in steamy room|day luxurious pamper relax sauna spa steam bath unwind steambath
🧗|person climbing|climb climber mountain rock scale up
🧗‍♂️|man climbing|climb climber mountain rock scale up
🧗‍♀️|woman climbing|climb climber mountain rock scale up
🤺|person fencing|fencer sword
🏇|horse racing|jockey racehorse riding sport
⛷️|skier|ski snow
🏂|snowboarder|ski snow snowboard sport
🏌️|person golfing|ball birdie caddy driving golf green putt range tee pga
🏌️‍♂️|man golfing|ball birdie caddy driving golf green putt range tee pga
🏌️‍♀️|woman golfing|ball birdie caddy driving golf green putt range tee pga
🏄|person surfing|beach ocean sport surf surfer swell waves
🏄‍♂️|man surfing|beach ocean sport surf surfer swell waves
🏄‍♀️|woman surfing|beach ocean person sport surf surfer swell waves
🚣|person rowing boat|canoe cruise fishing lake oar paddle raft river row rowboat
🚣‍♂️|man rowing boat|canoe cruise fishing lake oar paddle raft river row rowboat
🚣‍♀️|woman rowing boat|canoe cruise fishing lake oar paddle raft river row rowboat
🏊|person swimming|freestyle sport swim swimmer triathlon
🏊‍♂️|man swimming|freestyle sport swim swimmer triathlon
🏊‍♀️|woman swimming|freestyle man sport swim swimmer triathlon
⛹️|person bouncing ball|athletic basketball championship dribble net player throw
⛹️‍♂️|man bouncing ball|athletic basketball championship dribble net player throw
⛹️‍♀️|woman bouncing ball|athletic basketball championship dribble net player throw
🏋️|person lifting weights|barbell bodybuilder deadlift lifter powerlifting weight weightlifter workout
🏋️‍♂️|man lifting weights|barbell bodybuilder deadlift lifter powerlifting weight weightlifter workout
🏋️‍♀️|woman lifting weights|barbell bodybuilder deadlift lifter powerlifting weight weightlifter workout
🚴|person biking|bicycle bicyclist bike cycle cyclist riding sport
🚴‍♂️|man biking|bicycle bicyclist bike cycle cyclist riding sport
🚴‍♀️|woman biking|bicycle bicyclist bike cycle cyclist riding sport
🚵|person mountain biking|bicycle bicyclist bike cycle cyclist riding sport
🚵‍♂️|man mountain biking|bicycle bicyclist bike cycle cyclist riding sport
🚵‍♀️|woman mountain biking|bicycle bicyclist bike cycle cyclist riding sport
🤸|person cartwheeling|active cartwheel excited flip gymnastics happy somersault
🤸‍♂️|man cartwheeling|active cartwheel excited flip gymnastics happy somersault
🤸‍♀️|woman cartwheeling|active cartwheel excited flip gymnastics happy somersault
🤼|people wrestling|combat duel grapple ring tournament wrestle
🤼‍♂️|men wrestling|combat duel grapple ring tournament wrestle
🤼‍♀️|women wrestling|combat duel grapple ring tournament wrestle
🤽|person playing water polo|sport swimming waterpolo
🤽‍♂️|man playing water polo|sport swimming waterpolo
🤽‍♀️|woman playing water polo|sport swimming waterpolo
🤾|person playing handball|athletics ball catch chuck hurl lob pitch sport throw toss
🤾‍♂️|man playing handball|athletics ball catch chuck hurl lob pitch sport throw toss
🤾‍♀️|woman playing handball|athletics ball catch chuck hurl lob pitch sport throw toss
🤹|person juggling|act balance balancing handle juggle manage multitask skill
🤹‍♂️|man juggling|act balance balancing handle juggle manage multitask skill
🤹‍♀️|woman juggling|act balance balancing handle juggle manage multitask skill
🧘|person in lotus position|cross legged legs meditation peace relax serenity yoga yogi zen meditate calm
🧘‍♂️|man in lotus position|cross legged legs meditation peace relax serenity yoga yogi zen
🧘‍♀️|woman in lotus position|cross legged legs meditation peace relax serenity yoga yogi zen
🛀|person taking bath|bathtub tub
🛌|person in bed|bedtime good goodnight hotel nap night sleep tired zzz
🧑‍🤝‍🧑|people holding hands|bae bestie bff couple dating flirt friends hand hold twins|12
👭|women holding hands|bae bestie bff couple dating flirt friends girls hand hold sisters twins
👫|woman and man holding hands|bae bestie bff couple dating flirt friends hand hold twins
👬|men holding hands|gemini couple man twins zodiac bae bestie bff boys brothers dating flirt friends hand hold
💏|kiss|anniversary babe bae couple date dating heart love muah mwah person romance together xoxo
👩‍❤️‍💋‍👨|kiss: woman, man|anniversary babe bae couple date dating heart love muah mwah person romance together xoxo
👨‍❤️‍💋‍👨|kiss: man, man|anniversary babe bae couple date dating heart love muah mwah person romance together xoxo
👩‍❤️‍💋‍👩|kiss: woman, woman|anniversary babe bae couple date dating heart love muah mwah person romance together xoxo
💑|couple with heart|anniversary babe bae dating kiss love person relationship romance together you
👩‍❤️‍👨|couple with heart: woman, man|anniversary babe bae dating kiss love person relationship romance together you
👨‍❤️‍👨|couple with heart: man, man|anniversary babe bae dating kiss love person relationship romance together you
👩‍❤️‍👩|couple with heart: woman, woman|anniversary babe bae dating kiss love person relationship romance together you
👨‍👩‍👦|family: man, woman, boy|child
👨‍👩‍👧|family: man, woman, girl|child
👨‍👩‍👧‍👦|family: man, woman, girl, boy|child
👨‍👩‍👦‍👦|family: man, woman, boy, boy|child
👨‍👩‍👧‍👧|family: man, woman, girl, girl|child
👨‍👨‍👦|family: man, man, boy|child
👨‍👨‍👧|family: man, man, girl|child
👨‍👨‍👧‍👦|family: man, man, girl, boy|child
👨‍👨‍👦‍👦|family: man, man, boy, boy|child
👨‍👨‍👧‍👧|family: man, man, girl, girl|child
👩‍👩‍👦|family: woman, woman, boy|child
👩‍👩‍👧|family: woman, woman, girl|child
👩‍👩‍👧‍👦|family: woman, woman, girl, boy|child
👩‍👩‍👦‍👦|family: woman, woman, boy, boy|child
👩‍👩‍👧‍👧|family: woman, woman, girl, girl|child
👨‍👦|family: man, boy|child
👨‍👦‍👦|family: man, boy, boy|child
👨‍👧|family: man, girl|child
👨‍👧‍👦|family: man, girl, boy|child
👨‍👧‍👧|family: man, girl, girl|child
👩‍👦|family: woman, boy|child
👩‍👦‍👦|family: woman, boy, boy|child
👩‍👧|family: woman, girl|child
👩‍👧‍👦|family: woman, girl, boy|child
👩‍👧‍👧|family: woman, girl, girl|child
🗣️|speaking head|face silhouette speak shout
👤|bust in silhouette|mysterious shadow
👥|busts in silhouette|bff bust everyone friend friends people
🫂|people hugging|comfort embrace farewell friendship goodbye hello hug love thanks|13
👪|family|child
🧑‍🧑‍🧒|family: adult, adult, child||15.1
🧑‍🧑‍🧒‍🧒|family: adult, adult, child, child||15.1
🧑‍🧒|family: adult, child||15.1
🧑‍🧒‍🧒|family: adult, child, child||15.1
👣|footprints|barefoot clothing footprint omw print walk
🫆|fingerprint|clue crime detective forensics identity mystery print safety security trace|16
`,
	nature: `
🐵|monkey face|animal banana
🐒|monkey|animal banana
🦍|gorilla|animal
🦧|orangutan|animal ape monkey|12
🐶|dog face|adorbs animal pet puppies puppy
🐕|dog|animal animals dogs pet
🦮|guide dog|accessibility animal blind|12
🐕‍🦺|service dog|accessibility animal assistance|12
🐩|poodle|animal dog fluffy
🐺|wolf|animal face
🦊|fox|animal face
🦝|raccoon|animal curious sly
🐱|cat face|animal kitten kitty pet
🐈|cat|animal animals cats kitten pet
🐈‍⬛|black cat|animal feline halloween meow unlucky|13
🦁|lion|leo alpha animal face mane order rawr roar safari strong zodiac
🐯|tiger face|animal big cat predator
🐅|tiger|animal big cat predator zoo
🐆|leopard|animal big cat predator zoo
🐴|horse face|animal dressage equine farm horses
🫎|moose|alces animal antlers elk mammal|15
🫏|donkey|animal ass burro hinny mammal mule stubborn|15
🐎|horse|animal equestrian farm racehorse racing
🦄|unicorn|face
🦓|zebra|animal stripe
🦌|deer|animal
🦬|bison|animal buffalo herd wisent|13
🐮|cow face|animal farm milk moo
🐂|ox|taurus animal animals bull farm zodiac
🐃|water buffalo|animal zoo
🐄|cow|animal animals farm milk moo
🐷|pig face|animal bacon farm pork
🐖|pig|animal bacon farm pork sow
🐗|boar|animal pig
🐽|pig nose|animal face farm smell snout
🐏|ram|aries animal horns male sheep zodiac zoo
🐑|ewe|animal baa farm female fluffy lamb sheep wool
🐐|goat|capricorn animal farm milk zodiac
🐪|camel|animal desert dromedary hump one
🐫|two-hump camel|animal bactrian desert
🦙|llama|alpaca animal guanaco vicuna wool
🦒|giraffe|animal spots
🐘|elephant|animal
🦣|mammoth|animal extinction large tusk woolly wooly|13
🦏|rhinoceros|animal
🦛|hippopotamus|animal hippo
🐭|mouse face|animal
🐁|mouse|animal animals
🐀|rat|animal
🐹|hamster|animal face pet
🐰|rabbit face|animal bunny pet
🐇|rabbit|animal bunny pet
🐿️|chipmunk|animal squirrel
🦫|beaver|animal dam teeth|13
🦔|hedgehog|animal spiny
🦇|bat|animal vampire
🐻|bear|animal face grizzly growl honey
🐻‍❄️|polar bear|animal arctic white|13
🐨|koala|animal australia bear down face marsupial under
🐼|panda|animal bamboo face
🦥|sloth|lazy slow|12
🦦|otter|animal fishing playful|12
🦨|skunk|animal stink|12
🦘|kangaroo|animal joey jump marsupial
🦡|badger|animal honey pester
🐾|paw prints|feet paws print
🦃|turkey|bird gobble thanksgiving
🐔|chicken|animal bird ornithology
🐓|rooster|animal bird ornithology
🐣|hatching chick|animal baby bird egg
🐤|baby chick|animal bird ornithology
🐥|front-facing baby chick|animal bird newborn ornithology
🐦|bird|animal ornithology
🐧|penguin|animal antarctica bird ornithology
🕊️|dove|bird fly ornithology peace
🦅|eagle|animal bird ornithology
🦆|duck|animal bird ornithology
🦢|swan|animal bird cygnet duckling ornithology ugly
🦉|owl|animal bird ornithology wise
🦤|dodo|animal bird extinction large ornithology|13
🪶|feather|bird flight light plumage|13
🦩|flamingo|animal bird flamboyant ornithology tropical|12
🦚|peacock|animal bird colourful ornithology ostentatious peahen pretty proud colorful
🦜|parrot|animal bird ornithology pirate talk
🪽|wing|angelic ascend aviation bird fly flying heavenly mythology soar|15
🐦‍⬛|blackbird|animal beak bird black caw corvid crow ornithology raven rook|15
🪿|goose|animal bird duck flock fowl gaggle gander geese honk ornithology silly|15
🐦‍🔥|phoenix|fantasy firebird rebirth reincarnation ascend ascension emerge glory immortal reinvent renewal revival revive rise transform|15.1
🐸|frog|animal face
🐊|crocodile|animal zoo
🐢|turtle|animal terrapin tortoise slow
🦎|lizard|animal reptile
🐍|snake|ophiuchus animal bearer serpent zodiac
🐲|dragon face|animal fairy fairytale tale
🐉|dragon|animal fairy fairytale knights tale
🦕|sauropod|brachiosaurus brontosaurus dinosaur diplodocus
🦖|T-Rex|tyrannosaurus dinosaur
🐳|spouting whale|animal beach face ocean
🐋|whale|animal beach ocean
🐬|dolphin|animal beach flipper ocean
🫍|orca|killer marine ocean whale|17
🦭|seal|animal lion ocean sea|13
🐟|fish|pisces animal dinner fishes fishing zodiac
🐠|tropical fish|animal fishes
🐡|blowfish|animal fish
🦈|shark|animal fish
🐙|octopus|animal creature ocean
🐚|spiral shell|animal beach conch sea
🪸|coral|change climate ocean reef sea|14
🪼|jellyfish|animal aquarium burn invertebrate jelly life marine ocean ouch plankton sea sting stinger tentacles|15
🦀|crab|cancer zodiac
🦞|lobster|animal bisque claws seafood
🦐|shrimp|food shellfish small
🦑|squid|animal food mollusc mollusk
🦪|oyster|diving pearl|12
🐌|snail|animal escargot garden nature slug slow
🦋|butterfly|insect pretty
🫌|monarch butterfly|caterpillar change fragile hope insect metamorphosis migration transformation|18
🐛|bug|animal garden insect
🐜|ant|animal garden insect
🐝|honeybee|animal bee bumblebee honey insect nature spring
🪲|beetle|animal bug insect|13
🐞|lady beetle|animal garden insect ladybird ladybug nature
🦗|cricket|orthoptera animal bug grasshopper insect
🪳|cockroach|animal insect pest roach|13
🕷️|spider|animal insect
🕸️|spider web|
🦂|scorpion|scorpio scorpius zodiac
🦟|mosquito|bite disease fever insect malaria pest virus
🪰|fly|animal disease insect maggot pest rotting|13
🪱|worm|animal annelid earthworm parasite|13
🦠|microbe|amoeba bacteria science virus
💐|bouquet|anniversary birthday date flower love plant romance
🌸|cherry blossom;flower|plant spring springtime
💮|white flower|
🪷|lotus|buddhism hinduism beauty calm flower peace purity serenity|14
🏵️|rosette|plant
🌹|rose|beauty elegant flower love plant red valentine
🥀|wilted flower|dying
🌺|hibiscus|flower plant
🌻|sunflower|flower outdoors plant sun
🌼|blossom|buttercup dandelion flower plant
🌷|tulip|blossom flower growth plant
🪻|hyacinth|bloom bluebonnet flower indigo lavender lilac lupine plant purple shrub snapdragon spring violet|15
🌱|seedling|plant sapling sprout young grow
🪴|potted plant|grow house nurturing decor pot|13
🌲|evergreen tree|christmas forest pine
🌳|deciduous tree|forest green habitat shedding
🌴|palm tree|beach plant tropical
🌵|cactus|desert drought nature plant
🌾|sheaf of rice|ear grain grains plant
🌿|herb|leaf plant
☘️|shamrock|irish plant
🍀|four leaf clover|4 irish lucky plant luck
🍁|maple leaf|falling
🍂|fallen leaf;leaves;autumn;fall|falling
🍃|leaf fluttering in wind|blow flutter
🪹|empty nest|branch home nesting|14
🪺|nest with eggs|bird branch egg nesting|14
🍄|mushroom|fungus toadstool
🪾|leafless tree|bare barren branches dead drought trunk winter wood|16
`,
	food: `
🍇|grapes|dionysus fruit grape
🍈|melon|cantaloupe fruit
🍉|watermelon|fruit
🍊|tangerine|c citrus fruit nectarine orange vitamin
🍋|lemon|citrus fruit sour
🍋‍🟩|lime|citrus cocktail fruit garnish margarita mojito refreshing salsa sour tequila tropical zest acidity key tangy|15.1
🍌|banana|fruit potassium
🍍|pineapple|colada fruit pina tropical
🥭|mango|food fruit tropical
🍎|red apple|diet food fruit health ripe
🍏|green apple|fruit
🍐|pear|fruit
🍑|peach|fruit
🍒|cherries|berries cherry fruit red
🍓|strawberry|berry fruit
🫐|blueberries|berries berry bilberry blue blueberry food fruit|13
🥝|kiwi fruit|food
🍅|tomato|food fruit vegetable
🫒|olive|food|13
🥥|coconut|colada palm pina
🥑|avocado|food fruit
🍆|aubergine|eggplant vegetable
🥔|potato|food vegetable
🥕|carrot|food vegetable
🌽|ear of corn|crops farm maize maze
🌶️|hot pepper|chilli spicy
🫑|pepper|bell capsicum sweet vegetable food|13
🥒|cucumber|food pickle vegetable
🫝|gherkin|brine condiment cucumber ferment pickle relish trouble|18
🥬|leafy green|bok cabbage choi kale lettuce pak burgers choy salad
🥦|broccoli|cabbage wild
🧄|garlic|flavouring flavoring|12
🧅|onion|flavouring flavoring|12
🥜|peanuts|food nut peanut vegetable
🫘|beans|food kidney legume small|14
🌰|chestnut|almond plant
🫚|root ginger|beer health herb natural spice|15
🫛|pea pod|beans beanstalk edamame legume soya vegetable veggie soybean|15
🍄‍🟫|brown mushroom|food fungi fungus nature pizza portobello shiitake shroom spore sprout toppings truffle vegetable vegetarian veggie|15.1
🫜|root vegetable|beetroot garden turnip beet food radish salad vegetarian|16
🍞|bread|carbs food grain loaf restaurant toast wheat
🥐|croissant|bread breakfast crescent food french roll
🥖|baguette bread|food french
🫓|flatbread|arepa bread food gordita lavash naan nan pitta pita|13
🥨|pretzel|convoluted twisted
🥯|bagel|bakery bread breakfast schmear
🥞|pancakes|breakfast crepe food hotcake pancake
🧇|waffle|breakfast iron unclear vague indecisive|12
🧀|cheese wedge|
🍖|meat on bone|
🍗|poultry leg|bone chicken drumstick hungry turkey
🥩|cut of meat|chop lamb pork red steak lambchop porkchop
🥓|bacon|breakfast food meat
🍔|hamburger|burger eat fast food hungry
🍟|french fries|chips fast food
🍕|pizza|cheese food hungry pepperoni slice
🌭|hot dog|frankfurter hotdog sausage
🥪|sandwich|bread
🌮|taco|mexican
🌯|burrito|mexican wrap
🫔|tamale|food mexican pamonha wrapped|13
🥙|stuffed flatbread|falafel food gyro kebab
🧆|falafel|chickpea meatball|12
🥚|egg|breakfast food
🍳|cooking|breakfast easy egg fried fry frying over pan restaurant side sunny up
🥘|shallow pan of food|casserole paella
🍲|pot of food|soup stew
🫕|fondue|cheese chocolate food melted pot ski|13
🥣|bowl with spoon|breakfast cereal congee oatmeal porridge
🥗|green salad|food
🍿|popcorn|corn film movie pop
🧈|butter|dairy|12
🧂|salt|condiment flavour mad salty shaker taste upset flavor
🥫|tinned food|can canned tin
🍱|bento box|food
🍘|rice cracker|food
🍙|rice ball|japanese food
🍚|cooked rice|food
🍛|curry rice|food
🍜|steaming bowl;noodles;ramen|chopsticks food noodle pho soup
🍝|spaghetti|food meatballs pasta restaurant
🍠|roasted sweet potato|food
🍢|oden|food kebab restaurant seafood skewer stick
🍣|sushi|food
🍤|fried shrimp|prawn tempura
🍥|fish cake with swirl|fishcake narutomaki pastry food restaurant
🥮|moon cake|autumn festival yuebing
🍡|dango|japanese dessert skewer stick sweet
🥟|dumpling|empanada gyoza jiaozi pierogi potsticker
🥠|fortune cookie|prophecy
🥡|takeout box|chinese chopsticks delivery food oyster pail takeaway
🍦|soft ice cream|dessert food icecream restaurant serve sweet
🍧|shaved ice|dessert restaurant sweet
🍨|ice cream|dessert food restaurant sweet
🍩|doughnut|breakfast dessert donut food sweet
🍪|cookie|biscuit chip chocolate dessert sweet
🎂|birthday cake;cake|bday celebration dessert happy pastry sweet
🍰|shortcake;cake|dessert pastry slice sweet
🧁|cupcake|bakery dessert sprinkles sugar sweet treat
🥧|pie|apple filling fruit meat pastry pumpkin slice
🍫|chocolate bar|candy dessert halloween sweet tooth
🍬|sweet|candy cavities dessert halloween restaurant tooth wrapper
🍭|lollipop|candy dessert food restaurant sweet
🍮|egg custard|dessert pudding sweet
🍯|honey pot|barrel bear food honeypot jar sweet
🍼|baby bottle|babies birth born drink infant milk newborn
🥛|glass of milk|drink
☕|hot beverage;coffee;tea|cafe caffeine chai drink morning steaming
🫖|teapot|brew drink food pot tea|13
🍵|teacup without handle;tea|beverage cup drink oolong
🍶|sake|bar beverage bottle cup drink restaurant
🍾|bottle with popping cork;champagne|bar drink
🍷|wine glass|alcohol bar beverage booze club drink drinking drinks restaurant
🍸|cocktail glass|alcohol bar booze club drink drinking drinks mad martini men
🍹|tropical drink|alcohol bar booze club cocktail drinking drinks drunk mai party tai tropics
🍺|beer mug|alcohol ale bar booze drink drinking drinks octoberfest oktoberfest pint stein summer
🍻|clinking beer mugs|alcohol bar booze bottoms cheers clink drinking drinks
🥂|clinking glasses;cheers;toast|celebrate clink drink glass
🥃|tumbler glass|scotch shot spirits whiskey whisky liquor
🫗|pouring liquid|accident drink empty glass oops pour spill water|14
🥤|cup with straw|drink fizzy juice malt milkshake pop soda soft water
🧋|bubble tea;boba|food milk pearl|13
🧃|drink carton|beverage box juice straw sweet|12
🧉|maté|drink|12
🧊|ice|cold cube iceberg|12
🥢|chopsticks|hashi jeotgarak kuaizi
🍽️|fork and knife with plate|cooking dinner eat
🍴|fork and knife|breakfast brekkie cooking cutlery delicious dinner eat feed food hungry lunch restaurant yum yummy breaky
🥄|spoon|eat tableware
🔪|kitchen knife|chef cooking hocho tool weapon
🫙|jar|condiment container empty nothing sauce store|14
🏺|amphora|aquarius drink jar jug zodiac cooking tool weapon
`,
	travel: `
🌍|globe showing Europe-Africa|earth world
🌎|globe showing Americas;earth;world;globe|
🌏|globe showing Asia-Australia|earth world
🌐|globe with meridians|earth internet web world worldwide
🗺️|world map|
🗾|map of Japan|
🧭|compass|direction magnetic navigation orienteering
🏔️|snow-capped mountain|cold
⛰️|mountain|
🛘|landslide|avalanche danger disaster earthquake mountain mudslide rocks|17
🌋|volcano|eruption mountain nature
🗻|Mount Fuji|mountain nature
🏕️|camping|tent
🏖️|beach with umbrella|
🏜️|desert|cactus
🏝️|desert island|palm tree
🏞️|national park|mountain river tree
🏟️|stadium|
🏛️|classical building|column
🏗️|building construction|crane site
🧱|brick|clay mortar wall bricks
🪨|rock|boulder heavy solid stone tough|13
🪵|wood|log lumber stump timber|13
🛖|hut|home house roundhouse shelter yurt|13
🏘️|houses|house
🏚️|derelict house|home
🏠|house;home|building country heart ranch settle simple suburban suburbia where
🏡|house with garden|building country heart home ranch settle simple suburban suburbia where
🏢|office building|city cubical job
🏣|Japanese post office|building
🏤|post office|european building
🏥|hospital|building doctor medicine
🏦|bank|building
🏨|hotel|building
🏩|love hotel|building
🏪|convenience store|24 building hours shop
🏫|school|building
🏬|department store|building
🏭|factory|building
🏯|Japanese castle|building
🏰|castle|european building
💒|wedding|chapel hitched nuptials romance
🗼|Tokyo tower|
🗽|Statue of Liberty|new ny nyc york
⛪|church|christian bless chapel cross religion
🕌|mosque|islam muslim religion masjid
🛕|Hindu temple||12
🕍|synagogue|jew jewish judaism religion temple
⛩️|Shinto shrine|religion torii
🕋|Kaaba|islam muslim religion hajj umrah
⛲|fountain|
⛺|tent|camping
🌁|foggy|fog
🌃|night with stars|star
🏙️|cityscape|city
🌄|sunrise over mountains|morning sun
🌅|sunrise|morning nature sun
🌆|cityscape at dusk|building city evening landscape sun sunset
🌇|sunset|building cityscape dusk sun
🌉|bridge at night|
♨️|hot springs|hotsprings steaming
🎠|carousel horse|entertainment
🛝|playground slide|park play amusement playing sliding theme|14
🎡|ferris wheel|amusement park theme
🎢|roller coaster|amusement park theme
💈|barber pole|cut fresh haircut shave
🎪|circus tent|
🚂|locomotive|caboose engine railway steam train trains travel
🚃|railway carriage|car electric train tram trolleybus travel
🚄|high-speed train|tgv railway shinkansen
🚅|bullet train|high speed nose railway shinkansen travel
🚆|train|arrived choo railway
🚇|metro|subway travel tube underground
🚈|light rail|arrived monorail railway
🚉|station|railway train
🚊|tram|trolleybus
🚝|monorail|vehicle
🚞|mountain railway|car carriage trip
🚋|tram car|bus trolley trolleybus
🚌|bus|coach school vehicle
🚍|oncoming bus|cars coach
🚎|trolleybus|bus tram trolley
🚐|minibus|bus drive van vehicle
🚑|ambulance|emergency vehicle
🚒|fire engine|truck
🚓|police car|cops patrol 5 0
🚔|oncoming police car|
🚕|taxi|cab cabbie car drive vehicle yellow
🚖|oncoming taxi|cab cabbie car drive hail yellow cars drove
🚗|car|automobile driving vehicle
🚘|oncoming car|drive vehicle automobile cars drove
🚙|sport utility vehicle|4x4 car drive off road recreational suv sportutility
🛻|pickup truck|automobile car flatbed pick up transportation|13
🚚|delivery truck|drive lorry vehicle car
🚛|articulated lorry|drive move truck vehicle car semi
🚜|tractor|vehicle
🏎️|racing car|zoom
🏍️|motorcycle|motorbike racing
🛵|motor scooter|
🦽|manual wheelchair|accessibility|12
🦼|powered wheelchair|accessibility motorized|12
🛺|auto rickshaw|tuk|12
🚲|bicycle|bike class cycle cycling cyclist gang ride spin spinning
🛴|kick scooter|
🛹|skateboard|board skate skater wheels
🛼|roller skate|blades skates sport|13
🚏|bus stop|busstop
🛣️|motorway|highway road
🛤️|railway track|train
🛢️|oil drum|
⛽|fuel pump|diesel petrol station fuelpump gas gasoline
🛞|wheel|circle turn tyre car tire vehicle|14
🚨|police car light|alarm alert beacon emergency revolving siren
🚥|horizontal traffic light|junction signal intersection stop stoplight
🚦|vertical traffic light|junction signal drove intersection stop stoplight
🛑|stop sign|octagonal
🚧|construction|barrier
🛙|lighthouse|beacon enlightenment guidance hope light maritime navigation sea signal|18
⚓|anchor|ship tool
🛟|lifebuoy|buoy float life preserver rescue ring safety save saver lifesaver swim|14
⛵|sailing boat|resort sea yacht sailboat
🛶|canoe|boat kayak
🚤|speedboat|billionaire boat lake luxury millionaire summer travel
🛳️|passenger ship|cruise liner
⛴️|ferry|boat passenger
🛥️|motorboat|boat motor
🚢|ship|boat passenger travel
✈️|aeroplane|fly flying jet plane travel airplane
🛩️|small aeroplane|aircraft light plane airplane
🛫|aeroplane departure|plane take off airplane check in departures
🛬|aeroplane arrival|arriving landing plane airplane arrivals
🪂|parachute|hang glide parasail parascend skydive|12
💺|seat|chair
🚁|helicopter|copter roflcopter travel vehicle
🚟|suspension railway|monorail
🚠|mountain cableway|cable gondola lift ski
🚡|aerial tramway|cable car gondola ropeway
🛰️|satellite|space
🚀|rocket|launch space travel rockets ship
🛸|flying saucer;UFO|aliens extraterrestrial extra terrestrial
🛎️|service bell|concierge hotel reception bellhop
🧳|luggage|bag packing roller suitcase travel
⌛|hourglass done|sand time timer
⏳|hourglass not done|flowing hours sand timer waiting yolo
⌚|watch|clock time wristwatch
⏰|alarm clock|hours hrs late time waiting
⏱️|stopwatch|clock time
⏲️|timer clock|
🕰️|mantelpiece clock|time
🕛|twelve o’clock|12 00 time
🕧|twelve-thirty|12 30 clock half past time
🕐|one o’clock|1 00 time
🕜|one-thirty|1 30 clock half past time
🕑|two o’clock|2 00 time
🕝|two-thirty|2 30 clock half past time
🕒|three o’clock|3 00 time
🕞|three-thirty|3 30 clock half past time
🕓|four o’clock|4 00 time
🕟|four-thirty|4 30 clock half past time
🕔|five o’clock|5 00 time
🕠|five-thirty|5 30 clock half past time
🕕|six o’clock|6 00 time
🕡|six-thirty|6 30 clock half past
🕖|seven o’clock|7 00 time 0
🕢|seven-thirty|7 30 clock half past
🕗|eight o’clock|8 00 time
🕣|eight-thirty|8 30 clock half past time
🕘|nine o’clock|9 00 time
🕤|nine-thirty|9 30 clock half past time
🕙|ten o’clock|10 00 time 0
🕥|ten-thirty|10 30 clock half past time
🕚|eleven o’clock|11 00 time
🕦|eleven-thirty|11 30 clock half past time
🌑|new moon|dark space
🌒|waxing crescent moon|dreams space
🌓|first quarter moon|space
🌔|waxing gibbous moon|space
🌕|full moon|space
🌖|waning gibbous moon|space
🌗|last quarter moon|half space third
🌘|waning crescent moon|space
🌙|crescent moon;moon;night|ramadan space
🌚|new moon face|space
🌛|first quarter moon face|space
🌜|last quarter moon face|dreams
🌡️|thermometer|temperature weather
☀️|sun;sunny|bright rays space sunshine weather
🌝|full moon face|bright
🌞|sun with face|beach bright day heat shine sunny sunshine weather
🪐|ringed planet|saturn saturnine|12
⭐|star|astronomy medium stars white
🌟|glowing star|glittery glow night shining sparkle win
🌠|shooting star|falling night space
🌌|milky way|space
☁️|cloud|cloudy weather
⛅|sun behind cloud|cloudy weather
⛈️|cloud with lightning and rain|thunder thunderstorm weather storm
🌤️|sun behind small cloud|weather
🌥️|sun behind large cloud|weather
🌦️|sun behind rain cloud|weather
🌧️|cloud with rain;rain|weather
🌨️|cloud with snow|cold weather
🌩️|cloud with lightning|weather
🌪️|tornado|cloud weather whirlwind
🌫️|fog|cloud weather
🌬️|wind face|blow cloud
🌀|cyclone|dizzy hurricane twister typhoon weather
🌈|rainbow|gay genderqueer glbt glbtq lesbian lgbt lgbtq lgbtqia nature pride queer rain trans transgender weather
🌂|closed umbrella|rain clothing
☂️|umbrella|open rain clothing
☔|umbrella with rain drops|open raindrops weather clothing drop
⛱️|umbrella on ground|beach sun sunshade rain
⚡|high voltage;lightning;zap|danger electric electricity nature thunder thunderbolt
❄️|snowflake|cold snow weather
☃️|snowman|cold man snow
⛄|snowman without snow|cold man
☄️|comet|space
🪋|meteor|apocalypse falling fireball gravity rock space star|18
🔥|fire|af burn flame hot lit litaf tool
💧|droplet|cold comic drop nature sad sweat tear water weather
🌊|water wave;ocean;sea|nature surf surfer surfing
`,
	fun: `
🎃|jack-o-lantern|celebration halloween pumpkin
🎄|Christmas tree|celebration
🎆|fireworks|boom celebration entertainment yolo
🎇|sparkler|boom celebration fireworks sparkle
🧨|firecracker|dynamite explosive fire fireworks light pop popping spark
✨|sparkles|magic sparkle star
🎈|balloon|birthday celebrate celebration
🎉|party popper;party;tada;celebrate|awesome birthday celebration excited hooray woohoo
🎊|confetti ball|celebrate celebration party woohoo
🎋|tanabata tree|japanese banner celebration
🎍|pine decoration|japanese bamboo celebration plant
🎎|Japanese dolls|celebration doll festival
🎏|carp streamer|japanese celebration koinobori sock wind
🎐|wind chime|bell celebration
🎑|moon viewing ceremony|celebration
🧧|red envelope|gift good hongbao lai luck money see
🎀|ribbon|celebration
🎁|wrapped gift|birthday bow box celebration christmas present surprise
🎗️|reminder ribbon|awareness celebration
🎟️|admission tickets|ticket
🎫|ticket|admission stub
🎖️|military medal|award celebration
🏆|trophy;win|champion prize slay sport victory champs winning
🏅|sports medal|award gold winner
🥇|1st place medal;gold;first|winner
🥈|2nd place medal;silver;second|
🥉|3rd place medal;bronze;third|
⚽|football|ball futbol soccer sport
⚾|baseball|ball sport
🥎|softball|ball glove sports underarm
🏀|basketball|ball hoop sport
🏐|volleyball|ball game
🏈|american football|ball bowl sport super
🏉|rugby football|ball sport
🎾|tennis|ball racquet sport
🥏|flying disc|catch throw ultimate
🎳|bowling|ball game sport strike
🏏|cricket match|ball bat game
🏑|field hockey|ball game stick
🏒|ice hockey|game puck stick
🥍|lacrosse|ball goal sports stick
🏓|table tennis|ball bat game paddle ping pingpong pong
🏸|badminton|birdie game racquet shuttlecock
🥊|boxing glove|bout match punch ring
🥋|martial arts uniform|judo karate taekwondo
🥅|goal net|football game hockey score sports
⛳|flag in hole|golf sport
⛸️|ice skate|rink skating
🎣|fishing pole|entertainment fish rod sport
🤿|diving mask|scuba snorkelling snorkeling|12
🎽|running top|athletics sash vest shirt
🎿|skis|snow sport ski
🛷|sledge|luge sled sleigh snow toboggan
🥌|curling stone|game rock
🎯|bullseye|bull dart direct entertainment game hit target
🪀|yo-yo|fluctuate toy|12
🪁|kite|fly soar|12
🔫|water pistol|gun handgun revolver tool weapon
🎱|pool 8 ball|8ball billiard eight game
🔮|crystal ball|fairy fairytale fantasy fortune future magic tale tool
🪄|magic wand|magician witch wizard|13
🎮|video game|controller entertainment
🕹️|joystick|game video videogame arcade
🎰|slot machine|casino gamble game gambling slots
🎲|game die|dice entertainment
🧩|puzzle piece|clue interlocking jigsaw
🧸|teddy bear|plaything plush stuffed toy
🪅|piñata|candy celebrate cinco de festive mayo party pinada celebration|13
🪩|mirror ball|dance disco glitter party|14
🪆|Russian dolls|babushka matryoshka nesting babooshka baboushka doll russia|13
♠️|spade suit|card game
♥️|heart suit|card emotion game hearts
♦️|diamond suit|card game
♣️|club suit|card game clubs
♟️|chess pawn|dupe expendable
🃏|joker|card game wildcard
🀄|mahjong red dragon|game
🎴|flower playing cards|japanese game card
🎭|performing arts|actor actress entertainment mask theater theatre thespian art
🖼️|framed picture|art museum painting frame
🎨|artist palette;art|colourful creative entertainment museum painting artsy arty colorful painter
🧵|thread|needle sewing spool string
🪡|sewing needle|embroidery sew stitches sutures tailoring thread|13
🧶|yarn|ball crochet knit
🪢|knot|cord rope tangled tie twine twist|13
`,
	things: `
👓|glasses|clothing eye eyeglasses eyewear
🕶️|sunglasses|dark eye eyewear glasses
🥽|goggles|dive eye protection scuba swimming welding
🥼|lab coat|clothes doctor dr experiment jacket scientist white
🦺|safety vest|emergency hi vis high jacket life|12
👔|tie|clothing employed necktie serious shirt
👕|t-shirt|blue casual clothes clothing collar dressed green shopping tshirt weekend
👖|jeans|blue casual clothes clothing denim dressed pants shopping trousers weekend
🧣|scarf|bundle cold neck up
🧤|gloves|hand
🧥|coat|brr bundle cold jacket up
🧦|socks|stocking
👗|dress|clothes clothing dressed fancy shopping
👘|kimono|clothing comfortable
🥻|sari|clothing dress|12
🩱|one-piece swimsuit|bathing suit swimming costume|12
🩲|briefs|bathing suit one piece pants swimsuit underwear|12
🩳|shorts|bathing suit boardshorts swim underwear pants swimsuit|12
👙|bikini|bathing beach clothing pool suit swim
👚|woman’s clothes|blouse clothing collar dress dressed lady shirt shopping
🪭|folding hand fan|clack clap cool cooling dance flirt flutter hot shy|15
👛|purse|clothes clothing coin dress fancy handbag shopping
👜|handbag|bag clothes clothing dress lady purse shopping
👝|clutch bag|clothes clothing dress handbag pouch purse
🛍️|shopping bags|bag hotel
🎒|backpack|backpacking bag bookbag education rucksack satchel school
🩴|flip-flop|beach sandals flipflop thong thongs zori sandal shoe|13
👞|man’s shoe|brown clothes clothing feet foot kick shoes shopping
👟|running shoe|athletic clothes clothing fast kick shoes shopping sneaker tennis trainers
🥾|hiking boot|backpacking brown camping outdoors shoe
🥿|flat shoe|ballet pump slip on slipper comfy flats
👠|high-heeled shoe|clothes clothing dress fashion heel heels shoes shopping stiletto woman
👡|woman’s sandal|clothing shoe
🩰|ballet shoes|dance|12
👢|woman’s boot|clothes clothing dress shoe shoes shopping
🪮|hair pick|afro comb groom|15
👑|crown|clothing family king medieval queen royal royalty win
👒|woman’s hat|clothes clothing garden hats party
🎩|top hat|clothes clothing fancy formal magic tophat
🎓|graduation cap|celebration clothing education hat scholar
🧢|billed cap|baseball bent dad hat
🪖|military helmet|army soldier war warrior|13
⛑️|rescue worker’s helmet|aid cross face hat
📿|prayer beads|clothing necklace religion
💄|lipstick|cosmetics date makeup
💍|ring|diamond engaged engagement married romance shiny sparkling wedding
💎|gem stone|diamond engagement jewel money romance wedding
🔇|muted speaker|mute quiet silent sound
🔈|speaker low volume|soft sound
🔉|speaker medium volume|sound
🔊|speaker high volume|loud music sound
📢|loudspeaker|address communication loud public sound
📣|megaphone|cheering sound call summon
📯|post horn|postal
🔔|bell|break church sound
🔕|bell with slash|forbidden mute no not prohibited quiet silent sound
🎼|musical score|music note
🎵|musical note;music|sound
🎶|musical notes|music note sound
🎙️|studio microphone|mic music
🎚️|level slider|music
🎛️|control knobs|music
🎤|microphone|karaoke mic music sing sound
🎧|headphone;headphones;music|earbud sound
📻|radio|entertainment tbt video
🎷|saxophone|instrument music sax
🎺|trumpet|instrument music
🪊|trombone|brass instrument jazz music sad slide|17
🪗|accordion|box concertina instrument music squeeze squeezebox|13
🎸|guitar|instrument music strat
🎹|musical keyboard|instrument music piano keys
🎻|violin|instrument music
🪕|banjo|music stringed|12
🥁|drum|drumsticks music
🪘|conga drum|beat instrument long rhythm|13
🪇|maracas|cha dance instrument music party percussion rattle shake shaker|15
🪈|flute|band fife flautist instrument marching music orchestra piccolo pipe recorder woodwind|15
🪉|harp|cupid instrument love music orchestra|16
📱|mobile phone|cell communication telephone
📲|mobile phone with arrow|build call cell communication receive telephone
☎️|telephone|phone
📞|telephone receiver|communication phone voip
📟|pager|communication
📠|fax machine|communication
🔋|battery|
🪫|low battery|drained electronic energy power|14
🔌|electric plug|electricity
💻|laptop;computer|office pc personal
🖥️|desktop computer|monitor
🖨️|printer|computer
⌨️|keyboard|computer
🖱️|computer mouse|
🖲️|trackball|computer
💽|computer disk|minidisk optical
💾|floppy disk|computer
💿|optical disk|cd blu ray computer dvd
📀|dvd|blu ray cd computer disk optical
🧮|abacus|calculation calculator
🎥|movie camera|bollywood cinema film hollywood record
🎞️|film frames|cinema movie
📽️|film projector|cinema movie video
🎬|clapper board|action movie film
📺|television|tv video
📷|camera|photo selfie snap tbt trip video
📸|camera with flash|video
📹|video camera|camcorder tbt
📼|videocassette|old school tape vcr vhs video
🔍|magnifying glass tilted left|lab pointing science search tool
🔎|magnifying glass tilted right|contact lab pointing science search tool
🕯️|candle|light
💡|light bulb;idea|comic electric
🔦|flashlight|electric light tool torch
🏮|red paper lantern|bar light restaurant
🪔|diya lamp|light oil|12
📔|notebook with decorative cover|book decorated education school writing
📕|closed book|education
📖|open book|education fantasy knowledge library novels reading
📗|green book|education fantasy library reading
📘|blue book|education fantasy library reading
📙|orange book|education fantasy library reading
📚|books|book education fantasy knowledge library novels reading school study
📓|notebook|
📒|ledger|notebook
📃|page with curl|document paper
📜|scroll|paper
📄|page facing up|document paper
📰|newspaper|communication news paper
🗞️|rolled-up newspaper|news paper
📑|bookmark tabs|mark marker
🔖|bookmark|mark
🏷️|label|tag
🪙|coin|dollar euro gold metal money rich silver treasure|13
💰|money bag;money|bank bet billion cash cost dollar gold million moneybag paid paying pot rich win
🪎|treasure chest|gem gold jewels loot money prize silver valuables wealth|17
💴|yen banknote|bank bill currency money note
💵|dollar banknote|bank bill currency money note
💶|euro banknote|100 bank bill currency money note rich
💷|pound banknote|bill currency money note sterling bank billion cash pounds
💸|money with wings|bank banknote bill billion cash dollar fly million note pay flying
💳|credit card|bank cash charge money pay
🧾|receipt|accounting bookkeeping evidence invoice proof
💹|chart increasing with yen|bank currency graph growth market money rise trend upward
✉️|envelope|e mail email letter
📧|e-mail|email letter
📨|incoming envelope|delivering e mail email letter receive sent
📩|envelope with arrow|communication down e mail email letter outgoing send sent
📤|outbox tray|box email letter mail sent
📥|inbox tray|box email letter mail receive zero
📦|package|box communication delivery parcel shipping
📫|closed mailbox with raised flag|postbox letterbox mail post box communication
📪|closed mailbox with lowered flag|postbox letterbox mail post box
📬|open mailbox with raised flag|mail postbox post box
📭|open mailbox with lowered flag|mail postbox post box
📮|postbox|mail mailbox
🗳️|ballot box with ballot|
✏️|pencil|
✒️|black nib|pen
🖋️|fountain pen|
🖊️|pen|ballpoint
🖌️|paintbrush|painting
🖍️|crayon|
📝|memo|communication media notes pencil note
🪌|rubber|correction delete drawing erase error mistake remove undo writing eraser rub|18
💼|briefcase|office
📁|file folder|
📂|open file folder|
🗂️|card index dividers|
📅|calendar|date
📆|tear-off calendar|
🗒️|spiral notepad|note pad
🗓️|spiral calendar|pad
📇|card index|old rolodex school
📈|chart increasing;chart|data graph growth right trend up upward
📉|chart decreasing|data down downward graph negative trend
📊|bar chart|data graph
📋|clipboard|do list notes
📌|pushpin;pin|collage
📍|round pushpin|location map pin
📎|paperclip|
🖇️|linked paperclips|link paperclip
📏|straight ruler|angle edge math straightedge
📐|triangular ruler|angle math rule set slide triangle
✂️|scissors|cut cutting paper tool
🗃️|card file box|
🗄️|file cabinet|filing paper
🗑️|wastebasket|can garbage trash waste
🔒|locked|closed padlock lock private
🔓|unlocked|lock open padlock unlock cracked
🔏|locked with pen|ink lock nib privacy
🔐|locked with key|bike closed lock secure
🔑|key|keys lock major password unlock
🗝️|old key|clue lock
🪍|net with handle|catch collect mesh trap|18
🔨|hammer|home improvement repairs tool
🪓|axe|ax chop hatchet split wood|12
⛏️|pick|hammer mining tool
⚒️|hammer and pick|tool
🛠️|hammer and wrench;tools|spanner tool
🗡️|dagger|knife weapon
⚔️|crossed swords|weapon
💣|bomb|boom comic dangerous explosion hot
🪃|boomerang|rebound repercussion weapon|13
🏹|bow and arrow|sagittarius archer archery tool weapon zodiac
🛡️|shield|weapon
🪚|carpentry saw|carpenter cut lumber tool trim|13
🔧|wrench|home improvement spanner tool
🪛|screwdriver|flathead handy screw tool|13
🔩|nut and bolt|home improvement tool
⚙️|gear|cog cogwheel tool
🗜️|clamp|compress tool vice
⚖️|balance scale|libra justice scales tool weight zodiac
🦯|guide cane|accessibility blind white probing|12
🔗|link|links
⛓️‍💥|broken chain|break breaking cuffs freedom|15.1
⛓️|chains|chain
🪝|hook|catch crook curve ensnare point selling|13
🧰|toolbox|box chest mechanic red tool
🧲|magnet|attraction horseshoe magnetic negative positive shape u
🪜|ladder|climb rung step|13
🪏|shovel|bury dig garden hole plant scoop snow spade|16
⚗️|alembic|chemistry tool
🧪|test tube;lab|chemist chemistry experiment science
🧫|petri dish|bacteria biologist biology culture lab
🧬|dna|biologist evolution gene genetics life
🔬|microscope|experiment lab science tool
🔭|telescope|contact extraterrestrial science tool
📡|satellite antenna|aliens contact dish science
💉|syringe|ill injection medicine needle doctor flu shot sick tool vaccination
🩸|drop of blood|bleed donation injury medicine menstruation|12
💊|pill|doctor drugs medicated medicine pills sick vitamin
🩹|plaster|injury sticking adhesive bandage|12
🩼|crutch|aid cane disability help hurt injured mobility stick|14
🩺|stethoscope|doctor heart medicine|12
🩻|x-ray|bones doctor medical skeleton skull xray|14
🚪|door|back closet front
🛗|lift|accessibility elevator hoist|13
🪞|mirror|makeup reflection reflector speculum|13
🪟|window|air frame fresh opening transparent view|13
🛏️|bed|hotel sleep
🛋️|couch and lamp|hotel
🪑|chair|seat sit|12
🚽|toilet|bathroom
🪠|plunger|cup force plumber poop suction toilet|13
🚿|shower|water
🛁|bath|bathtub
🪤|mousetrap|bait cheese lure mouse snare trap|13
🪒|razor|cut throat sharp shave|12
🧴|lotion bottle|moisturiser shampoo sunscreen moisturizer
🧷|safety pin|nappy punk rock diaper
🧹|broom|cleaning sweeping witch
🧺|basket|farming laundry picnic
🧻|roll of paper|towels toilet
🪣|bucket|cask pail vat|13
🧼|soap|bar bathing clean cleaning lather dish soapdish
🫧|bubbles|bubble burp clean floating pearl soap underwater|14
🪥|toothbrush|bathroom brush clean dental hygiene teeth toiletry|13
🧽|sponge|absorbing cleaning porous soak
🧯|fire extinguisher|extinguish quench
🛒|shopping cart|trolley
🚬|cigarette|smoking
⚰️|coffin|dead death vampire
🪦|headstone|cemetery dead grave graveyard memorial rip tomb tombstone|13
⚱️|funeral urn|ashes death
🧿|nazar amulet|bead blue charm evil eye talisman
🪬|hamsa|fatima mary miriam amulet fortune guide hand palm protect protection|14
🗿|moai|face moyai statue stoneface travel
🪧|placard|card demonstration notice picket plaque protest sign|13
🪪|identification card|id credentials driving licence security document license|14
`,
	signs: `
🏧|ATM sign|automated bank cash cashpoint money teller
🚮|litter in bin sign|litterbin
🚰|potable water|drinking
♿|wheelchair symbol|access handicap
🚹|men’s room|wc bathroom lavatory loo man toilet restroom
🚺|women’s room|wc bathroom lavatory loo toilet woman restroom
🚻|toilets|wc bathroom lavatory restroom toilet
🚼|baby symbol|changing
🚾|water closet|lavatory restroom toilet wc bathroom
🛂|passport control|
🛃|customs|packing
🛄|baggage claim|arrived bags case checked journey packing plane ready travel trip
🛅|left luggage|baggage case locker
⚠️|warning|caution
🚸|children crossing|child pedestrian traffic
⛔|no entry|do fail forbidden not pass prohibited traffic
🚫|prohibited|entry forbidden no not smoke
🚳|no bicycles|bicycle bike forbidden not prohibited
🚭|no smoking|forbidden not prohibited smoke
🚯|no littering|forbidden litter not prohibited
🚱|non-potable water|dry drinking prohibited
🚷|no pedestrians|forbidden not pedestrian prohibited
📵|no mobile phones|cell forbidden not phone prohibited telephone
🔞|no one under eighteen|18 age forbidden not prohibited restriction underage
☢️|radioactive|sign
☣️|biohazard|sign
⬆️|up arrow|cardinal direction north
↗️|up-right arrow|direction intercardinal northeast
➡️|right arrow|cardinal direction east
↘️|down-right arrow|direction intercardinal southeast
⬇️|down arrow|cardinal direction south
↙️|down-left arrow|direction intercardinal southwest
⬅️|left arrow|cardinal direction west
↖️|up-left arrow|direction intercardinal northwest
↕️|up-down arrow|
↔️|left-right arrow|
↩️|right arrow curving left|
↪️|left arrow curving right|
⤴️|right arrow curving up|
⤵️|right arrow curving down|
🔃|clockwise vertical arrows|arrow refresh reload
🔄|anticlockwise arrows button|again arrow counterclockwise deja refresh rewindershins vu
🔙|BACK arrow|
🔚|END arrow|
🔛|ON! arrow|mark
🔜|SOON arrow|brb omw
🔝|TOP arrow|homie up
🛐|place of worship|pray religion
⚛️|atom symbol|atheist
🕉️|om|hindu religion
✡️|Star of David|jewish judaism religion jew
☸️|wheel of dharma|buddhist religion
☯️|yin yang|difficult lives religion tao taoist total yinyang
✝️|Latin cross|christian religion christ
☦️|Orthodox cross|christian religion
☪️|star and crescent|islam muslim religion ramadan
☮️|peace symbol|healing peaceful
🕎|menorah|candelabrum candlestick hanukkah jewish judaism religion
🔯|dotted six-pointed star|fortune jewish judaism
🪯|khanda|deg fateh khalsa sikh sikhism tegh religion|15
♈|Aries|horoscope ram zodiac
♉|Taurus|bull horoscope ox zodiac
♊|Gemini|horoscope twins zodiac
♋|Cancer|crab horoscope zodiac
♌|Leo|horoscope lion zodiac
♍|Virgo|horoscope zodiac
♎|Libra|balance horoscope justice scales zodiac
♏|Scorpio|scorpius horoscope scorpion zodiac
♐|Sagittarius|archer horoscope zodiac
♑|Capricorn|goat horoscope zodiac
♒|Aquarius|bearer horoscope water zodiac
♓|Pisces|fish horoscope zodiac
⛎|Ophiuchus|bearer serpent snake zodiac
🔀|shuffle tracks button|arrow crossed
🔁|repeat button|arrow clockwise
🔂|repeat single button|arrow clockwise once
▶️|play button|arrow right triangle
⏩|fast-forward button|arrow double
⏭️|next track button|arrow scene triangle
⏯️|play or pause button|arrow right triangle
◀️|reverse button|arrow left triangle
⏪|fast reverse button|arrow double rewind
⏮️|last track button|arrow previous scene triangle
🔼|upwards button|arrow red up
⏫|fast up button|arrow double
🔽|downwards button|arrow down red
⏬|fast down button|arrow double
⏸️|pause button|bar double vertical
⏹️|stop button|square
⏺️|record button|circle
⏏️|eject button|
🎦|cinema|camera film movie
🔅|dim button|brightness low
🔆|bright button|brightness light
📶|antenna bars|bar cell communication mobile phone signal telephone
🛜|wireless|computer internet network wi fi wifi broadband connectivity hotspot router smartphone wlan|15
📳|vibration mode|cell communication mobile phone telephone
📴|mobile phone off|cell telephone
♀️|female sign|woman
♂️|male sign|man
⚧️|transgender symbol|trans|13
✖️|multiply|cancel heavy multiplication sign x
➕|plus;add|math maths sign
➖|minus|heavy sign math maths
➗|divide|division heavy math sign
🟰|heavy equals sign|equality math maths answer equal|14
♾️|infinity|forever unbounded universal
‼️|double exclamation mark|bangbang punctuation
⁉️|exclamation question mark|interrobang punctuation
❓|red question mark;question|punctuation
❔|white question mark|outlined punctuation
❕|white exclamation mark|bang outlined punctuation
❗|red exclamation mark;exclamation|bang punctuation
〰️|wavy dash|punctuation
💱|currency exchange|bank money
💲|heavy dollar sign|billion cash charge currency million money pay
⚕️|medical symbol|aesculapius medicine staff
♻️|recycling symbol|recycle
⚜️|fleur-de-lis|knights
🔱|trident emblem|anchor poseidon ship tool
📛|name badge|
🔰|Japanese symbol for beginner|chevron green leaf tool yellow
⭕|hollow red circle|heavy large o
✅|tick button;tick;check;done;yes|mark checked checkmark complete completed fixed
☑️|tick box with tick|check ballot checked done off
✔️|tick|mark check checked checkmark done heavy
❌|cross mark;cross;no;wrong|cancel multiplication multiply x
❎|cross mark button|multiplication multiply square x
➰|curly loop|curl
➿|double curly loop|curl
〽️|part alternation mark|
✳️|eight-spoked asterisk|
✴️|eight-pointed star|
❇️|sparkle|
©️|copyright|c
®️|registered|r trademark
™️|trade mark|tm trademark
🫟|splatter|drip holi ink liquid mess paint spill stain|16
#️⃣|keycap: #|
*️⃣|keycap: *|
0️⃣|keycap: 0|zero
1️⃣|keycap: 1|one
2️⃣|keycap: 2|two
3️⃣|keycap: 3|three
4️⃣|keycap: 4|four
5️⃣|keycap: 5|five
6️⃣|keycap: 6|six
7️⃣|keycap: 7|seven
8️⃣|keycap: 8|eight
9️⃣|keycap: 9|nine
🔟|keycap: 10|
🔠|input latin uppercase|abcd letters
🔡|input latin lowercase|abcd letters
🔢|input numbers|1234
🔣|input symbols|
🔤|input latin letters|abc alphabet
🅰️|A button (blood type)|
🆎|AB button (blood type)|
🅱️|B button (blood type)|
🆑|CL button|
🆒|COOL button|
🆓|FREE button|
ℹ️|information|i
🆔|ID button|identity
Ⓜ️|circled M|circle
🆕|NEW button|
🆖|NG button|
🅾️|O button (blood type)|
🆗|OK button|okay
🅿️|P button|parking
🆘|SOS button|help
🆙|UP! button|mark
🆚|VS button|versus
🈁|Japanese “here” button|katakana
🈂️|Japanese “service charge” button|katakana
🈷️|Japanese “monthly amount” button|ideograph
🈶|Japanese “not free of charge” button|ideograph
🈯|Japanese “reserved” button|ideograph
🉐|Japanese “bargain” button|ideograph
🈹|Japanese “discount” button|ideograph
🈚|Japanese “free of charge” button|ideograph
🈲|Japanese “prohibited” button|ideograph
🉑|Japanese “acceptable” button|ideograph
🈸|Japanese “application” button|ideograph
🈴|Japanese “passing grade” button|ideograph
🈳|Japanese “vacancy” button|ideograph
㊗️|Japanese “congratulations” button|ideograph
㊙️|Japanese “secret” button|ideograph
🈺|Japanese “open for business” button|ideograph
🈵|Japanese “no vacancy” button|ideograph
🔴|red circle|geometric
🟠|orange circle||12
🟡|yellow circle||12
🟢|green circle||12
🔵|blue circle|geometric
🟣|purple circle||12
🟤|brown circle||12
⚫|black circle|geometric
⚪|white circle|geometric
🟥|red square|card penalty|12
🟧|orange square||12
🟨|yellow square|card penalty|12
🟩|green square||12
🟦|blue square||12
🟪|purple square||12
🟫|brown square||12
⬛|black large square|geometric
⬜|white large square|geometric
◼️|black medium square|geometric
◻️|white medium square|geometric
◾|black medium-small square|geometric
◽|white medium-small square|geometric
▪️|black small square|geometric
▫️|white small square|geometric
🔶|large orange diamond|geometric
🔷|large blue diamond|geometric
🔸|small orange diamond|geometric
🔹|small blue diamond|geometric
🔺|red triangle pointed up|geometric
🔻|red triangle pointed down|geometric
💠|diamond with a dot|comic geometric
🔘|radio button|geometric
🔳|white square button|geometric outlined
🔲|black square button|geometric
`,
	flags: `
🏁|chequered flag|checkered finish flags game race racing sport win
🚩|triangular flag|post red construction golf
🎌|crossed flags|japanese celebration cross
🏴|black flag|waving
🏳️|white flag|surrender waving
🏳️‍🌈|rainbow flag|bisexual gay genderqueer glbt glbtq lesbian lgbt lgbtq lgbtqia pride queer trans transgender
🏳️‍⚧️|transgender flag|light blue pink trans white|13
🏴‍☠️|pirate flag|jolly roger plunder treasure
🇦🇨|flag: Ascension Island|ac
🇦🇩|flag: Andorra|ad
🇦🇪|flag: United Arab Emirates|ae
🇦🇫|flag: Afghanistan|af
🇦🇬|flag: Antigua & Barbuda|ag
🇦🇮|flag: Anguilla|ai
🇦🇱|flag: Albania|al
🇦🇲|flag: Armenia|am
🇦🇴|flag: Angola|ao
🇦🇶|flag: Antarctica|aq
🇦🇷|flag: Argentina|ar
🇦🇸|flag: American Samoa|as
🇦🇹|flag: Austria|at
🇦🇺|flag: Australia|au
🇦🇼|flag: Aruba|aw
🇦🇽|flag: Åland Islands|ax
🇦🇿|flag: Azerbaijan|az
🇧🇦|flag: Bosnia & Herzegovina|ba
🇧🇧|flag: Barbados|bb
🇧🇩|flag: Bangladesh|bd
🇧🇪|flag: Belgium|be
🇧🇫|flag: Burkina Faso|bf
🇧🇬|flag: Bulgaria|bg
🇧🇭|flag: Bahrain|bh
🇧🇮|flag: Burundi|bi
🇧🇯|flag: Benin|bj
🇧🇱|flag: St Barthélemy|bl
🇧🇲|flag: Bermuda|bm
🇧🇳|flag: Brunei|bn
🇧🇴|flag: Bolivia|bo
🇧🇶|flag: Caribbean Netherlands|bq
🇧🇷|flag: Brazil|br
🇧🇸|flag: Bahamas|bs
🇧🇹|flag: Bhutan|bt
🇧🇻|flag: Bouvet Island|bv
🇧🇼|flag: Botswana|bw
🇧🇾|flag: Belarus|by
🇧🇿|flag: Belize|bz
🇨🇦|flag: Canada|ca
🇨🇨|flag: Cocos (Keeling) Islands|cc
🇨🇩|flag: Congo - Kinshasa|cd
🇨🇫|flag: Central African Republic|cf
🇨🇬|flag: Congo - Brazzaville|cg
🇨🇭|flag: Switzerland|ch
🇨🇮|flag: Côte d’Ivoire|ci
🇨🇰|flag: Cook Islands|ck
🇨🇱|flag: Chile|cl
🇨🇲|flag: Cameroon|cm
🇨🇳|flag: China|cn
🇨🇴|flag: Colombia|co
🇨🇵|flag: Clipperton Island|cp
🇨🇶|flag: Sark|cq|16
🇨🇷|flag: Costa Rica|cr
🇨🇺|flag: Cuba|cu
🇨🇻|flag: Cape Verde|cv
🇨🇼|flag: Curaçao|cw
🇨🇽|flag: Christmas Island|cx
🇨🇾|flag: Cyprus|cy
🇨🇿|flag: Czechia|cz
🇩🇪|flag: Germany|de
🇩🇬|flag: Diego Garcia|dg
🇩🇯|flag: Djibouti|dj
🇩🇰|flag: Denmark|dk
🇩🇲|flag: Dominica|dm
🇩🇴|flag: Dominican Republic|do
🇩🇿|flag: Algeria|dz
🇪🇦|flag: Ceuta & Melilla|ea
🇪🇨|flag: Ecuador|ec
🇪🇪|flag: Estonia|ee
🇪🇬|flag: Egypt|eg
🇪🇭|flag: Western Sahara|eh
🇪🇷|flag: Eritrea|er
🇪🇸|flag: Spain|es
🇪🇹|flag: Ethiopia|et
🇪🇺|flag: European Union|eu
🇫🇮|flag: Finland|fi
🇫🇯|flag: Fiji|fj
🇫🇰|flag: Falkland Islands|fk
🇫🇲|flag: Micronesia|fm
🇫🇴|flag: Faroe Islands|fo
🇫🇷|flag: France|fr
🇬🇦|flag: Gabon|ga
🇬🇧|flag: United Kingdom|gb
🇬🇩|flag: Grenada|gd
🇬🇪|flag: Georgia|ge
🇬🇫|flag: French Guiana|gf
🇬🇬|flag: Guernsey|gg
🇬🇭|flag: Ghana|gh
🇬🇮|flag: Gibraltar|gi
🇬🇱|flag: Greenland|gl
🇬🇲|flag: Gambia|gm
🇬🇳|flag: Guinea|gn
🇬🇵|flag: Guadeloupe|gp
🇬🇶|flag: Equatorial Guinea|gq
🇬🇷|flag: Greece|gr
🇬🇸|flag: South Georgia & South Sandwich Islands|gs
🇬🇹|flag: Guatemala|gt
🇬🇺|flag: Guam|gu
🇬🇼|flag: Guinea-Bissau|gw
🇬🇾|flag: Guyana|gy
🇭🇰|flag: Hong Kong SAR China|hk
🇭🇲|flag: Heard Island & McDonald Islands|hm
🇭🇳|flag: Honduras|hn
🇭🇷|flag: Croatia|hr
🇭🇹|flag: Haiti|ht
🇭🇺|flag: Hungary|hu
🇮🇨|flag: Canary Islands|ic
🇮🇩|flag: Indonesia|id
🇮🇪|flag: Ireland|ie
🇮🇱|flag: Israel|il
🇮🇲|flag: Isle of Man|im
🇮🇳|flag: India|in
🇮🇴|flag: British Indian Ocean Territory|io
🇮🇶|flag: Iraq|iq
🇮🇷|flag: Iran|ir
🇮🇸|flag: Iceland|is
🇮🇹|flag: Italy|it
🇯🇪|flag: Jersey|je
🇯🇲|flag: Jamaica|jm
🇯🇴|flag: Jordan|jo
🇯🇵|flag: Japan|jp
🇰🇪|flag: Kenya|ke
🇰🇬|flag: Kyrgyzstan|kg
🇰🇭|flag: Cambodia|kh
🇰🇮|flag: Kiribati|ki
🇰🇲|flag: Comoros|km
🇰🇳|flag: St Kitts & Nevis|kn
🇰🇵|flag: North Korea|kp
🇰🇷|flag: South Korea|kr
🇰🇼|flag: Kuwait|kw
🇰🇾|flag: Cayman Islands|ky
🇰🇿|flag: Kazakhstan|kz
🇱🇦|flag: Laos|la
🇱🇧|flag: Lebanon|lb
🇱🇨|flag: St Lucia|lc
🇱🇮|flag: Liechtenstein|li
🇱🇰|flag: Sri Lanka|lk
🇱🇷|flag: Liberia|lr
🇱🇸|flag: Lesotho|ls
🇱🇹|flag: Lithuania|lt
🇱🇺|flag: Luxembourg|lu
🇱🇻|flag: Latvia|lv
🇱🇾|flag: Libya|ly
🇲🇦|flag: Morocco|ma
🇲🇨|flag: Monaco|mc
🇲🇩|flag: Moldova|md
🇲🇪|flag: Montenegro|me
🇲🇫|flag: St Martin|mf
🇲🇬|flag: Madagascar|mg
🇲🇭|flag: Marshall Islands|mh
🇲🇰|flag: North Macedonia|mk
🇲🇱|flag: Mali|ml
🇲🇲|flag: Myanmar (Burma)|mm
🇲🇳|flag: Mongolia|mn
🇲🇴|flag: Macao SAR China|mo
🇲🇵|flag: Northern Mariana Islands|mp
🇲🇶|flag: Martinique|mq
🇲🇷|flag: Mauritania|mr
🇲🇸|flag: Montserrat|ms
🇲🇹|flag: Malta|mt
🇲🇺|flag: Mauritius|mu
🇲🇻|flag: Maldives|mv
🇲🇼|flag: Malawi|mw
🇲🇽|flag: Mexico|mx
🇲🇾|flag: Malaysia|my
🇲🇿|flag: Mozambique|mz
🇳🇦|flag: Namibia|na
🇳🇨|flag: New Caledonia|nc
🇳🇪|flag: Niger|ne
🇳🇫|flag: Norfolk Island|nf
🇳🇬|flag: Nigeria|ng
🇳🇮|flag: Nicaragua|ni
🇳🇱|flag: Netherlands|nl
🇳🇴|flag: Norway|no
🇳🇵|flag: Nepal|np
🇳🇷|flag: Nauru|nr
🇳🇺|flag: Niue|nu
🇳🇿|flag: New Zealand|nz
🇴🇲|flag: Oman|om
🇵🇦|flag: Panama|pa
🇵🇪|flag: Peru|pe
🇵🇫|flag: French Polynesia|pf
🇵🇬|flag: Papua New Guinea|pg
🇵🇭|flag: Philippines|ph
🇵🇰|flag: Pakistan|pk
🇵🇱|flag: Poland|pl
🇵🇲|flag: St Pierre & Miquelon|pm
🇵🇳|flag: Pitcairn Islands|pn
🇵🇷|flag: Puerto Rico|pr
🇵🇸|flag: Palestinian Territories|ps
🇵🇹|flag: Portugal|pt
🇵🇼|flag: Palau|pw
🇵🇾|flag: Paraguay|py
🇶🇦|flag: Qatar|qa
🇷🇪|flag: Réunion|re
🇷🇴|flag: Romania|ro
🇷🇸|flag: Serbia|rs
🇷🇺|flag: Russia|ru
🇷🇼|flag: Rwanda|rw
🇸🇦|flag: Saudi Arabia|sa
🇸🇧|flag: Solomon Islands|sb
🇸🇨|flag: Seychelles|sc
🇸🇩|flag: Sudan|sd
🇸🇪|flag: Sweden|se
🇸🇬|flag: Singapore|sg
🇸🇭|flag: St Helena, Ascension & Tristan da Cunha|sh
🇸🇮|flag: Slovenia|si
🇸🇯|flag: Svalbard & Jan Mayen|sj
🇸🇰|flag: Slovakia|sk
🇸🇱|flag: Sierra Leone|sl
🇸🇲|flag: San Marino|sm
🇸🇳|flag: Senegal|sn
🇸🇴|flag: Somalia|so
🇸🇷|flag: Suriname|sr
🇸🇸|flag: South Sudan|ss
🇸🇹|flag: São Tomé & Príncipe|st
🇸🇻|flag: El Salvador|sv
🇸🇽|flag: Sint Maarten|sx
🇸🇾|flag: Syria|sy
🇸🇿|flag: Eswatini|sz
🇹🇦|flag: Tristan da Cunha|ta
🇹🇨|flag: Turks & Caicos Islands|tc
🇹🇩|flag: Chad|td
🇹🇫|flag: French Southern and Antarctic Lands|tf
🇹🇬|flag: Togo|tg
🇹🇭|flag: Thailand|th
🇹🇯|flag: Tajikistan|tj
🇹🇰|flag: Tokelau|tk
🇹🇱|flag: Timor-Leste|tl
🇹🇲|flag: Turkmenistan|tm
🇹🇳|flag: Tunisia|tn
🇹🇴|flag: Tonga|to
🇹🇷|flag: Türkiye|tr
🇹🇹|flag: Trinidad & Tobago|tt
🇹🇻|flag: Tuvalu|tv
🇹🇼|flag: Taiwan|tw
🇹🇿|flag: Tanzania|tz
🇺🇦|flag: Ukraine|ua
🇺🇬|flag: Uganda|ug
🇺🇲|flag: US Outlying Islands|um u s
🇺🇳|flag: United Nations|un
🇺🇸|flag: United States|us
🇺🇾|flag: Uruguay|uy
🇺🇿|flag: Uzbekistan|uz
🇻🇦|flag: Vatican City|va
🇻🇨|flag: St Vincent & the Grenadines|vc
🇻🇪|flag: Venezuela|ve
🇻🇬|flag: British Virgin Islands|vg
🇻🇮|flag: US Virgin Islands|vi u s
🇻🇳|flag: Vietnam|vn
🇻🇺|flag: Vanuatu|vu
🇼🇫|flag: Wallis & Futuna|wf
🇼🇸|flag: Samoa|ws
🇽🇰|flag: Kosovo|xk
🇾🇪|flag: Yemen|ye
🇾🇹|flag: Mayotte|yt
🇿🇦|flag: South Africa|za
🇿🇲|flag: Zambia|zm
🇿🇼|flag: Zimbabwe|zw
🏴󠁧󠁢󠁥󠁮󠁧󠁿|flag: England|gbeng
🏴󠁧󠁢󠁳󠁣󠁴󠁿|flag: Scotland|gbsct
🏴󠁧󠁢󠁷󠁬󠁳󠁿|flag: Wales|gbwls
`
};
