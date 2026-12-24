"""Build an offline city index from GeoNames cities15000 + admin1CodesASCII.
Usage: python scripts/prepare-city-data.py <cities15000.zip> <admin1CodesASCII.txt>
Source: https://download.geonames.org/export/dump/ (CC BY 4.0).
No user photographs or coordinates are sent to GeoNames.
"""
import json, re, sys, zipfile
from pathlib import Path

translations = {
    '264371':'雅典', '292223':'杜拜', '292968':'阿布達比',
    '5368361':'洛杉磯', '5391959':'舊金山', '5128581':'紐約', '5809844':'西雅圖',
    '5391811':'聖地牙哥', '5392171':'聖荷西', '5506956':'拉斯維加斯',
    '1850147':'東京', '1853909':'大阪', '1857910':'京都', '1863967':'福岡',
    '2128295':'札幌', '1856057':'名古屋', '1848354':'橫濱', '1859171':'神戶',
    '1886760':'蘇州', '1793743':'宿州', '1796236':'上海', '1816670':'北京',
    '1808926':'杭州', '1799962':'南京', '1790645':'無錫', '1815286':'成都',
    '1814906':'重慶', '1809858':'廣州', '1795565':'深圳', '1784658':'鄭州',
    '1668341':'台北', '1668399':'台中', '1673820':'高雄', '1668355':'台南',
    '1819729':'香港', '1821274':'澳門', '1835848':'首爾', '1838524':'釜山',
    '2988507':'巴黎', '2643743':'倫敦', '3169070':'羅馬', '3173435':'米蘭',
    '3164603':'威尼斯', '3176959':'佛羅倫斯', '2950159':'柏林', '2867714':'慕尼黑',
    '2761369':'維也納', '3067696':'布拉格', '3054643':'布達佩斯', '3117735':'馬德里',
    '3128760':'巴塞隆納', '2759794':'阿姆斯特丹', '2800866':'布魯塞爾',
    '1880252':'新加坡', '1735161':'吉隆坡', '1609350':'曼谷', '1153671':'清邁',
    '1581130':'河內', '1566083':'胡志明市', '1642911':'雅加達',
    '2147714':'雪梨', '2158177':'墨爾本', '2174003':'布里斯本',
    '6167865':'多倫多', '6173331':'溫哥華', '6077243':'蒙特婁',
    '360630':'開羅', '993800':'約翰尼斯堡', '3369157':'開普敦',
    '745044':'伊斯坦堡', '2267057':'里斯本', '2618425':'哥本哈根',
    '2673730':'斯德哥爾摩', '3143244':'奧斯陸', '658225':'赫爾辛基',
}
region_names = {
    'US.CA':'加州', 'US.NY':'紐約州', 'US.NV':'內華達州', 'US.WA':'華盛頓州',
    'US.TX':'德州', 'US.FL':'佛羅里達州', 'US.HI':'夏威夷州', 'US.AZ':'亞利桑那州',
    'US.IL':'伊利諾州', 'US.MA':'麻薩諸塞州', 'US.DC':'華盛頓特區',
    'CN.04':'江蘇省', 'CN.01':'安徽省', 'CN.02':'浙江省', 'CN.23':'上海市',
    'CN.22':'北京市', 'CN.30':'廣東省', 'CN.32':'四川省', 'CN.33':'重慶市',
    'JP.22':'京都府', 'JP.40':'東京都', 'JP.32':'大阪府', 'JP.12':'北海道',
    'JP.28':'沖繩縣', 'JP.19':'神奈川縣', 'JP.13':'兵庫縣',
    'GR.ESYE31':'阿提卡', 'AE.03':'杜拜', 'AE.01':'阿布達比',
    'CA.02':'卑詩省', 'CA.08':'安大略省', 'CA.10':'魁北克省',
}
regions = {}
for line in Path(sys.argv[2]).read_text(encoding='utf-8').splitlines():
    code, name, *_ = line.split('\t')
    regions[code] = region_names.get(code, name)
cities = []
for line in zipfile.ZipFile(sys.argv[1]).read('cities15000.txt').decode('utf-8').splitlines():
    p = line.split('\t')
    if p[7] == 'PPLX':  # neighbourhoods are not separate city markers
        continue
    aliases = list(dict.fromkeys([p[1], p[2]] + [a for a in p[3].split(',') if re.search('[\u3400-\u9fff]', a)]))
    cities.append([p[0], translations.get(p[0], p[1]), p[8], p[10], float(p[4]), float(p[5]), int(p[14]), '|'.join(aliases[:8]), p[7]])
data = {'cities': cities, 'regions': regions, 'source':'GeoNames cities15000 + admin1CodesASCII, downloaded 2026-12-12; CC BY 4.0'}
Path('src/city-data.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('Prepared', len(cities), 'offline cities')
