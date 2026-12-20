"""Irregular English word forms, including King James ones, so a search for one
form finds the others (go -> went, gone, goeth; speak -> spake, spoken...).
Regular endings (-s, -ed, -ing, -ly…) are handled by the stemmed search index,
and -eth / -est / -edst by search._forms."""

GROUPS = """
arise arose arisen ariseth arisest
awake awoke awaked awaketh
be am is are was were been being art wast wert
bear bare bore born borne beareth barest
beat beaten beateth
become became becometh
beget begat begotten begetteth
begin began begun beginneth
behold beheld beholdeth beholdest
bid bade bidden biddeth
bind bound bindeth
bite bit bitten biteth
bleed bled bleedeth
blow blew blown bloweth
break brake broke broken breaketh
bring brought bringeth bringest broughtest
build built builded buildeth
burn burnt burned burneth
buy bought buyeth
cast casteth castest
catch caught catcheth
choose chose chosen chooseth
cleave clave cleft cloven cleaveth
cling clung
come came cometh comest camest
creep crept creepeth
cut cutteth
dig digged dug diggeth
do did done doeth doth doest dost didst
draw drew drawn draweth
dream dreamed dreamt
drink drank drunk drunken drinketh
drive drave drove driven driveth
dwell dwelt dwelleth dwellest
eat ate eaten eateth eatest
fall fell fallen falleth
feed fed feedeth
feel felt feeleth
fight fought fighteth
find found findeth
flee fled fleeth
fly flew flown flieth
forbid forbad forbade forbidden
forget forgat forgot forgotten forgetteth
forgive forgave forgiven forgiveth forgavest forgivest
forsake forsook forsaken forsaketh
freeze froze frozen
get gat got gotten getteth
give gave given giveth givest gavest
go went gone goeth goest
grind ground grindeth
grow grew grown groweth
hang hanged hung hangeth
have has had hath hast hadst having
hear heard heareth hearest heardest
hide hid hidden hideth hidest
hold held holdeth holdest
hurt hurteth
keep kept keepeth keepest keptest
kneel knelt kneeled
know knew known knoweth knowest knewest
lay laid layeth layest
lead led leadeth leadest
lean leaned leant leaneth
leap leaped leapt leapeth
learn learned learnt
leave left leaveth
lend lent lendeth
let letteth
lie lay lain lieth liest
lose lost loseth
make made maketh makest madest
mean meant meaneth
meet met meeteth
pay paid payeth
put putteth puttest
read readeth
rend rent rendeth
rid ridden
ride rode ridden rideth
ring rang rung
rise rose risen riseth
run ran runneth
say said saith sayest saidst
see saw seen seeth seest sawest
seek sought seeketh seekest
sell sold selleth
send sent sendeth sendest sentest
set setteth
shake shook shaken shaketh
shine shone shined shineth
shoot shot shooteth
show shew showed shewed shown shewn sheweth showeth shewest
shut shutteth
sing sang sung singeth
sink sank sunk sinketh
sit sat sitteth sittest
slay slew slain slayeth
sleep slept sleepeth sleepest
smite smote smitten smiteth
sow sowed sown soweth
speak spake spoke spoken speaketh speakest
spend spent spendeth
spit spat spitted
spread spreadeth
spring sprang sprung springeth
stand stood standeth standest
steal stole stolen stealeth
stick stuck
sting stung
stink stank stunk stinketh
strike struck stricken striketh
strive strove striven striveth
swear sware swore sworn sweareth
sweep swept
swim swam swum
take took taken taketh takest tookest
teach taught teacheth teachest
tear tare tore torn teareth
tell told telleth tellest
think thought thinketh thinkest
throw threw thrown throweth
tread trode trod trodden treadeth
understand understood understandeth
wake woke waked woken waketh
wear ware wore worn weareth
weep wept weepeth weepest
win won winneth
wind wound
withdraw withdrew withdrawn
withhold withheld withholdeth
work wrought worketh workest
wring wrung
write wrote written writeth
child children
man men
woman women
brother brethren brothers
foot feet
tooth teeth
ox oxen
mouse mice
goose geese
louse lice
die died dieth dying dead
"""

INDEX = {}
for _line in GROUPS.strip().splitlines():
    _words = _line.split()
    for _w in _words:
        INDEX.setdefault(_w, [])
        for _x in _words:
            if _x not in INDEX[_w]:
                INDEX[_w].append(_x)


def related(word):
    """Other forms of an irregular word, including itself; [word] if none known."""
    return INDEX.get(word, [word])
