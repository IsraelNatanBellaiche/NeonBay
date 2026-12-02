# NEON BAY 3.0 - the cast of NPC templates (ara3d / MakeHuman CC0 parameters) and the player.
# python3 -I tools/humans/roster.py OUTDIR  -> writes one ara-character JSON per template + roster.json (tags for spawning)
import json, os, sys
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
BASE = dict(detail='low', rig='game', faceBones=True, faceShapes=True, speechShapes=True, teeth='none', tongue=False,
            animations=False, carry='none', weapon='none', vehicle='none', restPose='A')
def eth(a, s, c): return dict(african=a, asian=s, caucasian=c)
T = []
def add(id, tags, preset=None, **p):
    # separate pieces (top / bottom / jacket) are only dressed when the MakeHuman outfit is switched off
    if not preset and any(k in p for k in ('top', 'bottom', 'jacket')) and 'outfit' not in p: p['outfit'] = 'none'
    T.append(dict(id=id, tags=tags, preset=preset, params=dict(BASE, name=id, **p)))
# --- everyday city people
add('m_cau_casual', ['civ', 'day', 'night', 'D', 'R', 'C'], seed=101, gender=1, age=0.48, muscle=0.55, weight=0.5, height=0.55, **eth(0.05, 0.05, 0.9), skin='young_caucasian_male', eyes='brown', eyebrows='eyebrow001', eyelashes='eyelashes01', hair='short02', hairTint='#5a3b22', facialHair='stubble', outfit='male_casualsuit01', shoes='sneakers')
add('f_cau_casual', ['civ', 'day', 'night', 'D', 'R', 'C', 'P'], seed=102, gender=0, age=0.45, muscle=0.45, weight=0.45, height=0.5, **eth(0.05, 0.05, 0.9), skin='young_caucasian_female', eyes='bluegreen', eyebrows='eyebrow002', eyelashes='eyelashes02', hair='ponytail01', outfit='female_casualsuit02', shoes='shoes02')
add('m_afr_casual', ['civ', 'day', 'night', 'D', 'R', 'C', 'P'], seed=103, gender=1, age=0.5, muscle=0.62, weight=0.5, height=0.6, **eth(0.9, 0.05, 0.05), skin='young_african_male', eyes='darkbrown', eyebrows='eyebrow003', eyelashes='eyelashes01', hair='buzz', hairColor='#141010', facialHair='short_beard', beardColor='#151010', outfit='male_casualsuit03', shoes='sneakers')
add('f_afr_casual', ['civ', 'day', 'night', 'D', 'R', 'C', 'P'], seed=104, gender=0, age=0.46, muscle=0.5, weight=0.5, height=0.55, **eth(0.9, 0.05, 0.05), skin='young_african_female', eyes='darkbrown', eyebrows='eyebrow005', eyelashes='eyelashes02', hair='box_braids', hairColor='#1a1412', outfit='female_casualsuit01', shoes='shoes02', earrings='small_hoops', earringMetal='gold')
add('m_asi_casual', ['civ', 'day', 'night', 'D', 'R', 'C'], seed=105, gender=1, age=0.46, muscle=0.5, weight=0.45, height=0.45, **eth(0.05, 0.9, 0.05), skin='young_asian_male', eyes='blackbrown', eyebrows='eyebrow004', eyelashes='eyelashes01', hair='short01', hairTint='#1a1614', outfit='male_casualsuit04', shoes='shoes01')
add('f_asi_casual', ['civ', 'day', 'night', 'D', 'R', 'C', 'P'], seed=106, gender=0, age=0.44, muscle=0.45, weight=0.42, height=0.45, **eth(0.05, 0.9, 0.05), skin='young_asian_female', eyes='blackbrown', eyebrows='eyebrow006', eyelashes='eyelashes03', hair='bob01', hairTint='#1c1714', outfit='female_casualsuit02', shoes='shoes02')
add('m_cau_middle', ['civ', 'day', 'D', 'R', 'C'], seed=107, gender=1, age=0.62, muscle=0.45, weight=0.68, height=0.5, **eth(0.05, 0.05, 0.9), skin='middleage_caucasian_male', eyes='grey', eyebrows='eyebrow007', eyelashes='eyelashes01', hair='short03', hairTint='#4a3828', facialHair='mustache', beardColor='#3a2a1e', outfit='male_casualsuit05', shoes='shoes03')
add('f_cau_middle', ['civ', 'day', 'D', 'R', 'C'], seed=108, gender=0, age=0.62, muscle=0.45, weight=0.6, height=0.5, **eth(0.1, 0.0, 0.9), skin='middleage_caucasian_female', eyes='blue', eyebrows='eyebrow008', eyelashes='eyelashes02', hair='bob02', hairTint='#6b4a2e', top='lace_top', bottom='pencil_skirt_midi', shoes='loafers', earrings='pearl_drops', earringMetal='silver')
add('m_heavy', ['civ', 'day', 'night', 'R', 'C', 'P'], seed=109, gender=1, age=0.55, muscle=0.4, weight=0.92, height=0.55, **eth(0.3, 0.1, 0.6), skin='middleage_caucasian_male', eyes='brown', eyebrows='eyebrow009', eyelashes='eyelashes01', hair='short04', hairTint='#2a1d14', facialHair='full_beard', beardColor='#2a1d14', top='oversized_tee', bottom='cargo_shorts', shoes='slides')
add('f_heavy', ['civ', 'day', 'R', 'C', 'P'], seed=110, gender=0, age=0.55, muscle=0.4, weight=0.85, height=0.5, **eth(0.6, 0.0, 0.4), skin='middleage_african_female', eyes='brown', eyebrows='eyebrow010', eyelashes='eyelashes02', hair='afro01', outfit='female_casualsuit01', shoes='shoes02')
# --- business district
add('m_business', ['civ', 'business', 'day', 'D', 'M'], seed=111, gender=1, age=0.58, muscle=0.5, weight=0.55, height=0.6, **eth(0.1, 0.1, 0.8), skin='middleage_caucasian_male', eyes='blue', eyebrows='eyebrow001', eyelashes='eyelashes01', hair='short04', hairTint='#3b2a1e', outfit='set_suit_tie', shoes='oxfords')
add('f_business', ['civ', 'business', 'day', 'D', 'M'], seed=112, gender=0, age=0.5, muscle=0.45, weight=0.45, height=0.55, **eth(0.1, 0.4, 0.5), skin='young_asian_female', eyes='brown', eyebrows='eyebrow002', eyelashes='eyelashes04', hair='bob02', hairTint='#1c1714', outfit='set_pantsuit', shoes='heels')
add('m_afr_business', ['civ', 'business', 'day', 'D', 'M'], seed=113, gender=1, age=0.52, muscle=0.55, weight=0.5, height=0.62, **eth(0.9, 0.0, 0.1), skin='middleage_african_male', eyes='darkbrown', eyebrows='eyebrow003', eyelashes='eyelashes01', hair='short01', hairTint='#120e0c', facialHair='goatee', beardColor='#120e0c', outfit='set_suit_tie', shoes='oxfords', garmentStyles={'set_suit_tie': {'pattern': 'suiting', 'color': '#22304a'}, 'suit_jacket': {'pattern': 'suiting', 'color': '#22304a'}, 'suit_trousers': {'pattern': 'suiting', 'color': '#22304a'}, 'suit_shirt_tie': {'pattern': 'solid', 'color': '#eef2f7', 'color2': '#7a1020'}})
# --- seniors
add('m_elder', ['civ', 'senior', 'day', 'R', 'P', 'C'], seed=114, gender=1, age=0.9, muscle=0.35, weight=0.55, height=0.45, **eth(0.05, 0.05, 0.9), skin='old_caucasian_male', eyes='grey', eyebrows='eyebrow011', eyelashes='eyelashes01', hair='short03', hairColor='#d0d0d0', hairTint='#d8d8d8', facialHair='mustache', beardColor='#d6d6d6', outfit='male_casualsuit06', shoes='loafers', hat='fedora01')
add('f_elder', ['civ', 'senior', 'day', 'R', 'P', 'C'], seed=115, gender=0, age=0.9, muscle=0.35, weight=0.6, height=0.4, **eth(0.7, 0.0, 0.3), skin='old_african_female', eyes='brown', eyebrows='eyebrow012', eyelashes='eyelashes01', hair='bob01', hairTint='#cfcfcf', top='lace_top', bottom='pencil_skirt_maxi', shoes='loafers')
add('m_asi_elder', ['civ', 'senior', 'day', 'R', 'P'], seed=116, gender=1, age=0.85, muscle=0.4, weight=0.45, height=0.4, **eth(0.0, 0.95, 0.05), skin='old_asian_male', eyes='blackbrown', eyebrows='eyebrow004', eyelashes='eyelashes01', hair='buzz', hairColor='#bdbdbd', outfit='male_casualsuit02', shoes='shoes01')
# --- teens (the youngest the data allows: 12+)
add('m_teen', ['civ', 'teen', 'day', 'R', 'P', 'promenade'], seed=117, gender=1, ageYears=15, muscle=0.45, weight=0.4, height=0.5, **eth(0.3, 0.2, 0.5), skin='young_caucasian_male', eyes='brown', eyebrows='eyebrow001', eyelashes='eyelashes01', hair='short02', hairTint='#6b4a2e', top='oversized_tee', bottom='baggy_jeans', shoes='sneakers', hat='baseball_cap')
add('f_teen', ['civ', 'teen', 'day', 'R', 'P', 'promenade'], seed=118, gender=0, ageYears=15, muscle=0.4, weight=0.4, height=0.5, **eth(0.6, 0.1, 0.3), skin='young_african_female', eyes='darkbrown', eyebrows='eyebrow005', eyelashes='eyelashes02', hair='ponytail01', hairTint='#2a1d14', top='school_shirt', bottom='baggy_jeans', shoes='sneakers')
# --- beach and sport
add('m_beach', ['civ', 'beach', 'day', 'promenade'], seed=119, gender=1, age=0.45, muscle=0.7, weight=0.45, height=0.6, **eth(0.2, 0.1, 0.7), skin='young_caucasian_male', eyes='lightblue', eyebrows='eyebrow001', eyelashes='eyelashes01', hair='short01', hairTint='#c8a060', top='singlet', bottom='resort_shorts', shoes='flipflops')
add('f_beach', ['civ', 'beach', 'day', 'promenade'], seed=120, gender=0, age=0.42, muscle=0.55, weight=0.4, height=0.55, **eth(0.1, 0.2, 0.7), skin='young_caucasian_female', eyes='green', eyebrows='eyebrow002', eyelashes='eyelashes03', hair='long01', hairTint='#8a5a32', top='bikini_top', bottom='bikini_bottom', shoes='sandals')
add('m_jogger', ['civ', 'sport', 'day', 'P', 'promenade', 'R'], seed=121, gender=1, age=0.42, muscle=0.72, weight=0.4, height=0.55, **eth(0.8, 0.0, 0.2), skin='young_african_male', eyes='darkbrown', eyebrows='eyebrow003', eyelashes='eyelashes01', hair='buzz', hairColor='#0e0b09', top='tank_top', bottom='cargo_shorts', shoes='sneakers')
add('f_jogger', ['civ', 'sport', 'day', 'P', 'promenade', 'R'], seed=122, gender=0, age=0.42, muscle=0.65, weight=0.38, height=0.55, **eth(0.1, 0.3, 0.6), skin='young_caucasian_female', eyes='brownlight', eyebrows='eyebrow006', eyelashes='eyelashes02', hair='ponytail01', hairTint='#3b2a1e', outfit='female_sportsuit01', shoes='sneakers')
# --- jobs and services
add('police', ['police'], 'The Police Officer (USA)', seed=123)
add('paramedic', ['medic'], 'The Paramedic', seed=124)
add('firefighter', ['fireman'], None, seed=125, gender=1, age=0.5, muscle=0.75, weight=0.55, height=0.62, **eth(0.2, 0.1, 0.7), skin='young_caucasian_male', eyes='brown', eyebrows='eyebrow001', eyelashes='eyelashes01', hair='short02', hairTint='#3b2a1e', facialHair='stubble', top='uniform_shirt_long', bottom='fatigue_pants', shoes='combat_boots', hat='hard_hat', accessories=['reflective_vest', 'gloves'], garmentStyles={'uniform_shirt_long': {'pattern': 'solid', 'color': '#2b2620', 'color2': '#2b2620'}, 'fatigue_pants': {'pattern': 'solid', 'color': '#b8925a'}, 'hard_hat': {'pattern': 'solid', 'color': '#c1121f'}})
add('worker', ['worker', 'day', 'C', 'R'], 'The Road Worker', seed=126)
add('waiter', ['waiter'], None, seed=127, gender=1, age=0.45, muscle=0.5, weight=0.45, height=0.55, **eth(0.1, 0.1, 0.8), skin='young_caucasian_male', eyes='brown', eyebrows='eyebrow004', eyelashes='eyelashes01', hair='short04', hairTint='#2a1d14', top='uniform_shirt', bottom='suit_trousers', shoes='oxfords', garmentStyles={'uniform_shirt': {'pattern': 'solid', 'color': '#f2f2f0', 'color2': '#f2f2f0'}, 'suit_trousers': {'pattern': 'solid', 'color': '#16171b'}})
add('chef', ['chef'], 'The Chef', seed=128)
add('security', ['security', 'night', 'D', 'M'], 'The Security Guard', seed=129)
add('lifeguard', ['lifeguard', 'beach'], 'The Lifeguard', seed=130)
add('photographer', ['civ', 'tourist', 'day', 'promenade', 'P', 'D'], 'The Photographer', seed=131)
add('gangster', ['gang', 'night'], 'The Gangster', seed=132)
add('dj', ['civ', 'night', 'club', 'D', 'promenade'], 'The DJ', seed=133)
add('pilot', ['pilot'], 'The Airline Pilot', seed=134)
# --- the hero: one identity (same body and face) in every outfit the phone offers (player only, never spawned as NPC)
HERO = dict(seed=777, gender=1, age=0.5, muscle=0.72, weight=0.48, height=0.55, proportions=0.62, **eth(0.15, 0.1, 0.75),
            skin='young_caucasian_male', skinTint='#f3e6dc', eyes='brown', eyebrows='eyebrow001', eyelashes='eyelashes01',
            hair='short01', hairTint='#2a1d14', facialHair='stubble', beardColor='#241a13')
def hero(id, hair=None, **p):
    q = dict(HERO, **p)
    if hair: q['hair'] = hair
    add(id, ['player'], None, **q)
S = lambda pattern=None, color=None, color2=None: {k: v for k, v in (('pattern', pattern), ('color', color), ('color2', color2)) if v}
hero('hero_casual', top='tank_top', jacket='racing_jacket', bottom='baggy_jeans', shoes='sneakers', accessories=['watch'],
     garmentStyles={'tank_top': S('solid', '#ecebe6'), 'racing_jacket': S('leather', '#26262b', '#cd2736'), 'baggy_jeans': S('denim', '#2b4a7a', '#8aa4c6')})
hero('hero_suit', outfit='set_suit_tie', shoes='oxfords', accessories=['watch_gold'],
     garmentStyles={'set_suit_tie': S('suiting', '#1b1d22'), 'suit_jacket': S('suiting', '#1b1d22'), 'suit_trousers': S('suiting', '#1b1d22'), 'suit_shirt_tie': S('solid', '#f2f2f2', '#7a1020')})
hero('hero_sport', top='singlet', bottom='cargo_shorts', shoes='sneakers', accessories=['headphones', 'watch'],
     garmentStyles={'singlet': S('rib', '#ff2e88', '#e02775'), 'cargo_shorts': S('solid', '#16171a', '#2a2b30'), 'headphones': S('solid', '#111111')})
hero('hero_beach', top='none', bottom='resort_shorts', shoes='flipflops', accessories=['sunglasses'],
     garmentStyles={'resort_shorts': S('tropical', '#25b5ff', '#ffd23f')})
hero('hero_street', top='oversized_tee', bottom='baggy_jeans', shoes='sneakers', hat='baseball_cap', carry='backpack',
     garmentStyles={'oversized_tee': S('jersey', '#2b2d42'), 'baggy_jeans': S('denim', '#24324a', '#6f86a8'), 'baseball_cap': S('jersey', '#c1121f', '#a50f1a'), 'backpack': S('solid', '#151517')})
hero('hero_work', top='uniform_shirt_long', bottom='cargo_pants', shoes='combat_boots', hat='hard_hat', accessories=['reflective_vest', 'gloves'],
     garmentStyles={'uniform_shirt_long': S('solid', '#ff7a1a', '#e0661a'), 'cargo_pants': S('solid', '#2b3a55', '#1f2a3f'), 'hard_hat': S('solid', '#ffd23f')})
hero('hero_super', top='techwear_jacket', bottom='techwear_pants', shoes='combat_boots', accessories=['belt'],
     garmentStyles={'techwear_jacket': S('solid', '#c1121f', '#ffd23f'), 'techwear_pants': S('solid', '#1d4ed8', '#ffd23f'), 'belt': S('leather', '#ffd23f')})
hero('hero_night', hair='none', top='techwear_jacket', bottom='techwear_pants', shoes='combat_boots', accessories=['neon_accents', 'gloves'],
     garmentStyles={'techwear_jacket': S('techwear', '#17181d', '#25e0ff'), 'techwear_pants': S('techwear', '#17181d', '#25e0ff')})
hero('hero_police', top='uniform_shirt', bottom='uniform_trousers', shoes='combat_boots', hat='baseball_cap', accessories=['utility_belt', 'police_badge'],
     garmentStyles={'uniform_shirt': S('solid', '#1e3a8a', '#1d2535'), 'uniform_trousers': S('solid', '#1d2535', '#c9a24a'), 'baseball_cap': S('jersey', '#1d2535', '#1d2535')})
hero('hero_pilot', top='fatigue_shirt', bottom='fatigue_pants', shoes='combat_boots', accessories=['aviators', 'watch'],
     garmentStyles={'fatigue_shirt': S('solid', '#4b5a3a', '#ff9800'), 'fatigue_pants': S('solid', '#4b5a3a')})
hero('hero_neon', top='oversized_tee', bottom='baggy_jeans', shoes='sneakers', hat='baseball_cap',
     garmentStyles={'oversized_tee': S('jersey', '#ff2e88'), 'baggy_jeans': S('solid', '#25e0ff', '#25e0ff'), 'baseball_cap': S('jersey', '#39ff14', '#2fd010')})
hero('hero_gold', outfit='set_suit_tie', shoes='oxfords', accessories=['watch_gold', 'aviators', 'gold_chains'],
     garmentStyles={'set_suit_tie': S('solid', '#d4af37'), 'suit_jacket': S('solid', '#d4af37'), 'suit_trousers': S('solid', '#d4af37'), 'suit_shirt_tie': S('solid', '#f5f5f5', '#1a1a1a')})
# --- the hero's interchangeable parts (phone > character): hair meshes and heads (beards); only those meshes are kept
PART = dict(HERO, top='none', bottom='resort_shorts', shoes='flipflops')
for h in ['short02', 'short03', 'short04', 'long01', 'ponytail01', 'afro01', 'mohawk', 'none']:
    add('hh_' + h, ['part', 'hair:' + h], None, **dict(PART, hair=h))
for b in ['none', 'full_beard', 'goatee', 'mustache']:
    add('hb_' + b, ['part', 'head:' + b], None, **dict(PART, facialHair=b))
add('hb_buzz', ['part', 'head:buzz'], None, **dict(PART, hair='buzz'))
for t in T:
    doc = {'kind': 'ara-character', 'version': 1}
    if t['preset']: doc['preset'] = t['preset']
    p = dict(t['params'])
    if t['preset']:
        # keep the preset's look, override only the technical settings and the name
        p = {k: v for k, v in p.items() if k in BASE or k in ('name', 'seed')}
    doc['params'] = p
    json.dump(doc, open(os.path.join(OUT, t['id'] + '.json'), 'w'), indent=1)
json.dump([{'id': t['id'], 'tags': t['tags']} for t in T], open(os.path.join(OUT, 'roster.json'), 'w'), indent=1)
print(len(T), 'templates')
