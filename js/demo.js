// Source artwork is a Web Mercator map. Keep the preview in geographic coordinates.
export function geo(x,y) {
  const col=5860+(x+1300)/1024, row=3797+(y+890)/1024;
  return {lat:Math.atan(Math.sinh(Math.PI*(1-2*row/8192)))*180/Math.PI,lng:col*360/8192-180};
}
export const landmarks=[
  [364,310,'Cubbon Park','trees'],[1030,124,'Ulsoor Lake','waves'],[230,945,'Lalbagh','trees'],
  [4,430,'Sampangi Rama Nagar'],[200,0,'Vasanth Nagar'],[655,45,'Shivaji Nagar'],
  [665,669,'Richmond Town'],[339,753,'Shanti Nagar'],[1045,659,'Austin Town'],
  [1110,323,'Halasuru'],[860,506,'Brigade Rd','road'],[667,259,'MG Road','road'],
  [750,880,'Langford Town'],[334,122,'Vidhana Soudha','landmark'],[1340,530,'Indiranagar'],
  [-357,464,'Chickpet'],[-120,660,'Kalasipalya'],[-327,155,'Gandhi Nagar'],[475,-182,'Cantonment','train-front'],
  [1090,-190,'Fraser Town'],[1150,1060,'Koramangala'],[12,1130,'Basavanagudi'],[250,548,'Kasturba Rd','road']
];
const path=[[222,838],[234,793],[258,725],[276,681],[279,668],[290,657],[329,626],[338,623],[427,635],[445,633],[460,627],[478,609],[495,575],[502,567],[585,495],[620,473],[644,453],[668,437],[681,428],[724,409],[735,401],[765,315],[786,255],[815,180],[837,178],[861,151],[871,146],[911,150],[941,146]].map(p=>geo(...p));
const lengths=[0];
for(let i=1;i<path.length;i++) lengths.push(lengths[i-1]+Math.hypot(path[i].lat-path[i-1].lat,path[i].lng-path[i-1].lng));
export function sample(progress=.51) {
  const d=lengths.at(-1)*progress;
  let j=1;
  while(lengths[j]<d && j<path.length-1) j++;
  const a=path[j-1],b=path[j],f=(d-lengths[j-1])/(lengths[j]-lengths[j-1]);
  const pos={lat:a.lat+f*(b.lat-a.lat),lng:a.lng+f*(b.lng-a.lng)};
  return {phase:progress>=1?'done':'ride',mode:'bike',service:'Bike',name:'Aarav Mehta',rating:'4.9',number:'KA 01 · 1234',
    pickup:path[0],drop:path.at(-1),from:'Lalbagh Main Gate, Bengaluru',to:'Ulsoor Lake, Bengaluru',
    fare:'124',payment:'UPI',code:'DEMO',path,pos,past:[...path.slice(0,j),pos],progress};
}
