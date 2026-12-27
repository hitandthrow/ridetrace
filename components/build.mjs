import {build} from 'esbuild';
await build({
  entryPoints:['ride.jsx'], bundle:true, format:'esm', minify:true,
  legalComments:'inline', jsx:'automatic', outfile:'../vendor/ride.js',
  define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{
    name:'use-local-fonts',
    setup(b){
      b.onResolve({filter:/theme-neutral\/fonts\.css$/},()=>({path:'local',namespace:'local'}));
      b.onLoad({filter:/.*/,namespace:'local'},()=>({contents:'',loader:'css'}));
    }
  }]
});
