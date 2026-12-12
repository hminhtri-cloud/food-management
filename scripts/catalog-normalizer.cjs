const fraction=value=>{const parts=value.trim().split(/\s+/);let total=0;for(const part of parts){if(part.includes('/')){const [a,b]=part.split('/').map(Number);if(!b)return NaN;total+=a/b;}else total+=Number(part);}return total;};
const canonical=value=>value.trim().toLowerCase().replace(/\s+/g,' ');
const countUnit=name=>/garlic/.test(name)?'tép':/onion|potato|carrot|shallot|beet|turnip|ginger/.test(name)?'củ':/celery|spring onion|leek/.test(name)?'cây':/egg|tomato|pepper|lemon|lime|apple|orange|avocado|banana|mango|cucumber|kiwi|pear|peach|aubergine/.test(name)?'quả':'cái';
const aliases={g:['g','g',1],gram:['g','g',1],grams:['g','g',1],kg:['kg','kg',1],kilogram:['kg','kg',1],ml:['ml','ml',1],l:['l','l',1],litre:['l','l',1],litres:['l','l',1],liter:['l','l',1],liters:['l','l',1],oz:['g','g',28.349523125],ounce:['g','g',28.349523125],ounces:['g','g',28.349523125],lb:['g','g',453.59237],lbs:['g','g',453.59237],pound:['g','g',453.59237],pounds:['g','g',453.59237],tsp:['tsp','tsp',1],tsps:['tsp','tsp',1],teaspoon:['tsp','tsp',1],teaspoons:['tsp','tsp',1],tbsp:['tbsp','tbsp',1],tbs:['tbsp','tbsp',1],tbls:['tbsp','tbsp',1],tablespoon:['tbsp','tbsp',1],tablespoons:['tbsp','tbsp',1],cup:['cup','cup',1],cups:['cup','cup',1],clove:['tép','tép',1],cloves:['tép','tép',1],can:['lon','lon',1],cans:['lon','lon',1],tin:['lon','lon',1],tins:['lon','lon',1],slice:['lát','lát',1],slices:['lát','lát',1],sprig:['nhánh','nhánh',1],sprigs:['nhánh','nhánh',1],bunch:['bó','bó',1],bunches:['bó','bó',1],stalk:['cây','cây',1],stalks:['cây','cây',1],stick:['thanh','thanh',1],sticks:['thanh','thanh',1],pinch:['nhúm','nhúm',1],pinches:['nhúm','nhúm',1],handful:['nắm','nắm',1],handfuls:['nắm','nắm',1],packet:['gói','gói',1],packets:['gói','gói',1]};
function parseMeasure(raw,name){
 let value=canonical(raw).replace(/¼/g,' 1/4').replace(/½/g,' 1/2').replace(/¾/g,' 3/4').replace(/⅓/g,' 1/3').replace(/⅔/g,' 2/3').replace(/\s+/g,' ').trim();
 if(!value||/to taste|as needed|as required|garnish|optional|some |enough|dash|drizzle|to serve|for frying|for greasing|to glaze|and .*(pepper|salt)|plus|or /.test(value))return null;
 // Explicit container masses, e.g. "2 x 400g tins". Never infer a can's size.
 let match=value.match(/^(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(g|kg|ml)\b/);
 if(match)return {quantity:Number(match[1])*Number(match[2]),unit:match[3]};
 match=value.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(.*)$/);if(!match)return null;
 let amount=fraction(match[1]),rest=match[2].replace(/^\.\s*/,'');if(!Number.isFinite(amount)||amount<=0)return null;
 // Unknown ranges and alternatives are not silently rounded or guessed.
 if(/^[-–/]|\d/.test(rest))return null;
 const token=rest.match(/^([a-z]+)\b/),info=token&&aliases[token[1]];
 let unit;
 if(info){amount*=info[2];unit=info[0];}
 else if(!rest||/^(large|medium|small|whole|beaten|chopped|diced|sliced|peeled|crushed|finely|fresh|ripe|boneless|thin|thick|skinless|raw|cooked|minced|washed|shredded|grated|drained|stewing|chicken breasts?|breasts?|fillets?)\b/.test(rest)){
  if(/sauce|sugar|salt|milk|cream|oil|water|flour|ground|pulp|powder|chilli powder|stock$|mince|^pork$|^beef brisket$/.test(canonical(name)))return null;
  unit=countUnit(canonical(name));
 }
 else return null;
 amount=Math.round(amount*100)/100;if(amount<=0||amount>99999999.99)return null;
 return {quantity:amount,unit};
}
function dishType(meal){const name=canonical(meal.name),category=canonical(meal.category||'');if(category==='dessert')return'DESSERT';if(/soup|\bshchi\b|\bchowder\b/.test(name))return'SOUP';if(/salad|\bslaw\b/.test(name))return'SALAD';if(category==='pasta'||/\brice\b|\bnoodles?\b|\bpasta\b|\brisotto\b|\bpho\b|\bcongee\b/.test(name))return'STAPLE';if(category==='starter'||/spring rolls/.test(name))return'SNACK';if(category==='side'||category==='vegetarian'||category==='vegan')return'VEGETABLE';return'SAVORY';}
module.exports={canonical,parseMeasure,dishType};
