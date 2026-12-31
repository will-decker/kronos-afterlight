// The display transform uses Bloodshot's AgX and 65 mm print response.
// Ported from its cinema_math.blood by Anomaly, MIT (see public/credits.txt).
// Unlike the final offline grade, the live glow is evaluated analytically.
vec3 grade(vec3 color,vec2 xy,float aspect){
    const mat3 inset=mat3(.84247906,.04232824,.04237565, .07843360,.87846864,.07843360, .07922375,.07916613,.87914297);
    const mat3 outset=mat3(1.196879,-.05289685,-.05297164, -.09802088,1.151903,-.09804345, -.09902974,-.09896118,1.151074);
    float vig=1.0/(1.0+.125088*dot(xy,xy)/(.25*(1.0+1.0/(aspect*aspect))));
    vec3 scene=inset*max(color,vec3(0))*vig*vig;
    vec3 ev=log2(max(scene,vec3(.0000001)))+12.47393;
    vec3 x=clamp(((ev-10.0)*1.04+10.0)/16.5,0.0,1.0);
    vec3 x2=x*x, x4=x2*x2;
    vec3 curve=(15.5*x2-40.14*x+31.96)*x4+(.4298-6.868*x)*x2+.1191*x-.00232;
    vec3 linear=pow(clamp(outset*curve,0.0,1.0),vec3(2.2));
    float luma=dot(linear, vec3(.2126,.7152,.0722));
    vec3 dyes=(luma+(linear-luma)*(1.14-.10*luma))*(.86+.18*smoothstep(.024,.405,luma));
    dyes*=mix(vec3(1),vec3(1.05,.78,.86),clamp(2.7*(dyes.r-max(dyes.g,dyes.b)),0.0,1.0));
    float toe=exp(-luma*13.0);
    dyes=dyes*mix(vec3(1),vec3(.83,.965,1.12),toe)+vec3(.00118,.00171,.00370)*toe;
    dyes=clamp(dyes,0.0,1.0)*mix(vec3(1),vec3(1.0,.976,.903),smoothstep(.47,.995,luma));
    vec3 printColor=mix(linear,dyes,.28);
    return mix(12.92*printColor,1.055*pow(printColor,vec3(1.0/2.4))-.055,step(vec3(.0031308),printColor));
}
