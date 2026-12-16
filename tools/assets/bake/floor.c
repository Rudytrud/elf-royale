// Bakes the arena cobblestone floor: albedo + normal map, unique over the whole 18x32 arena (no visible repeats).
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <stdint.h>
#define W_T 18
#define H_T 32
static int PX = 64;
static uint32_t hash2(int x,int y,int s){ uint32_t h=(uint32_t)(x*374761393 + y*668265263 + s*982451653); h=(h^(h>>13))*1274126177u; return h^(h>>16); }
static float rnd(int x,int y,int s){ return (hash2(x,y,s)&0xffffff)/16777216.0f; }
static float vn(float x,float y,int s){ int ix=floorf(x), iy=floorf(y); float fx=x-ix, fy=y-iy; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy);
  float a=rnd(ix,iy,s),b=rnd(ix+1,iy,s),c=rnd(ix,iy+1,s),d=rnd(ix+1,iy+1,s); return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy; }
static float fbm(float x,float y,int s,int o){ float a=0.5f,t=0; for(int i=0;i<o;i++){ t+=a*vn(x,y,s+i*17); x*=2.07f; y*=2.03f; a*=0.5f;} return t; }
static float clampf(float v,float a,float b){ return v<a?a:v>b?b:v; }
static float sstep(float a,float b,float x){ float t=clampf((x-a)/(b-a),0,1); return t*t*(3-2*t); }
int main(int argc,char**argv){
  if(argc>1) PX=atoi(argv[1]);
  int w=W_T*PX, h=H_T*PX;
  float *ht=malloc(sizeof(float)*w*h); unsigned char *alb=malloc(w*h*3), *nrm=malloc(w*h*3);
  const float CS=0.56f; // cobble cell size in tiles
  for(int py=0;py<h;py++) for(int px=0;px<w;px++){
    float x=(px+0.5f)/PX, y=(py+0.5f)/PX; // tile coords; y=0 at top of image (team1 back wall)
    // domain warp so rows meander
    float wx=x+ (fbm(x*0.35f,y*0.35f,3,3)-0.5f)*0.5f, wy=y+(fbm(x*0.35f+9,y*0.35f,4,3)-0.5f)*0.5f;
    // running-bond flagstone cobbles: rows of rounded blocks with jittered widths, slight per-stone rotation
    const float RH=1.12f, P=1.55f;
    int row=(int)floorf(wy/RH); float off=(row&1)?P*0.5f:0;
    float lx=wx-off; int k=(int)floorf(lx/P);
    float b0=(k+(rnd(k,row,1)-0.5f)*0.42f)*P, b1=(k+1+(rnd(k+1,row,1)-0.5f)*0.42f)*P;
    if(lx<b0){ k--; b1=b0; b0=(k+(rnd(k,row,1)-0.5f)*0.42f)*P; } else if(lx>b1){ k++; b0=b1; b1=(k+1+(rnd(k+1,row,1)-0.5f)*0.42f)*P; }
    int bx=k, by=row;
    float cxs=(b0+b1)*0.5f, cys=(row+0.5f)*RH + (rnd(bx,by,2)-0.5f)*0.05f;
    float ang=(rnd(bx,by,3)-0.5f)*0.10f, ca=cosf(ang), sa=sinf(ang);
    float qx=lx-cxs, qy=wy-cys; float rx_=ca*qx-sa*qy, ry_=sa*qx+ca*qy;
    float hw=(b1-b0)*0.5f-0.012f, hhh=RH*0.5f-0.012f, cr=0.16f+0.08f*rnd(bx,by,5);
    rx_+= (vn(x*5,y*5,31)-0.5f)*0.045f; ry_+=(vn(x*5+3,y*5,32)-0.5f)*0.045f;
    float ax=fabsf(rx_)-(hw-cr), ay=fabsf(ry_)-(hhh-cr);
    float ox=ax>0?ax:0, oy=ay>0?ay:0; float sdf=sqrtf(ox*ox+oy*oy)+fminf(fmaxf(ax,ay),0)-cr;
    float f1=0,f2=-2*sdf; (void)f1;
    float edge=(f2-f1)*0.5f; // distance to mortar line (tiles)
    float mort=0.012f+0.01f*vn(x*6,y*6,5);
    float st=sstep(mort,mort+0.035f,edge);                 // 0 in mortar, 1 on stone top
    float dome=sqrtf(clampf((edge-mort)/0.14f,0,1));
    float hh=st*(0.55f+0.45f*dome) + (fbm(x*9,y*9,7,3)-0.5f)*0.18f*st + (rnd(bx,by,4)-0.5f)*0.12f*st;
    // ---- snow: mortar first, low-frequency drifts, banks at the walls, worn lanes stay cleaner
    float lane=0; float bxs[2]={3.5f,14.5f};
    for(int i=0;i<2;i++){ float dxl=fabsf(x-bxs[i]); float l=sstep(1.5f,0.7f,dxl)*sstep(6.6f,8.0f,y)*sstep(6.6f,8.0f,H_T-y); if(l>lane) lane=l; }
    float wall=fmaxf(sstep(1.1f,0.0f,x), fmaxf(sstep(W_T-1.1f,W_T,x), fmaxf(sstep(1.0f,0.0f,y), sstep(H_T-1.0f,H_T,y))));
    float drift=fbm(x*0.42f,y*0.42f,11,4);
    float snowAmt=clampf((drift-0.5f)*3.0f,0,1)*(1-lane*0.7f);
    float inMortar=1-st;
    float bank=wall*sstep(0.35f,0.6f,fbm(x*2.2f,y*2.2f,13,3)+wall*0.5f);
    float dust=0.28f*snowAmt*sstep(0.35f,0.7f,fbm(x*6,y*6,17,3));
    float edgeSnow=sstep(0.09f,0.0f,edge-mort)*st*0.45f*(0.4f+snowAmt);   // snow caught against stone edges
    float snow=clampf(inMortar*(0.55f+0.4f*snowAmt)*(1-lane*0.5f) + dust + edgeSnow + bank,0,1);
    // ---- colours (linear-ish sRGB values, tone mapped later by the renderer)
    float v=rnd(bx,by,6), t2=rnd(bx,by,7);
    float base=0.60f+0.09f*v;
    float r=base*(0.97f+0.03f*t2), g=base*(0.98f+0.02f*t2), b=base*(1.01f+0.02f*(1-t2));
    if(rnd(bx,by,8)<0.10f){ r*=1.04f; g*=1.0f; b*=0.95f; }       // occasional warm sandstone
    if(rnd(bx,by,9)<0.10f){ r*=0.88f; g*=0.89f; b*=0.93f; }       // occasional dark basalt
    float spk=(fbm(x*14,y*14,21,3)-0.5f)*0.07f; r+=spk; g+=spk; b+=spk;
    float lw=lane*0.07f; r+=lw*1.1f; g+=lw; b+=lw*0.7f;               // worn lane paths: lighter, warmer (readable lanes)
    float rim=fmaxf(sstep(1.0f,0.2f,x),fmaxf(sstep(W_T-1.0f,W_T-0.2f,x),fmaxf(sstep(1.0f,0.2f,y),sstep(H_T-1.0f,H_T-0.2f,y))))*0.12f; r-=rim; g-=rim; b-=rim*0.8f;
    float ao=0.72f+0.28f*sstep(0.0f,0.10f,edge);                     // mortar occlusion
    r*=ao; g*=ao; b*=ao;
    float mr=0.44f,mg=0.45f,mb=0.50f; r=r*st+mr*(1-st); g=g*st+mg*(1-st); b=b*st+mb*(1-st);
    float sv=0.86f+0.08f*fbm(x*5,y*5,23,2);
    float sr=sv*0.93f, sg=sv*0.96f, sb=sv*1.02f;
    r=r*(1-snow)+sr*snow; g=g*(1-snow)+sg*snow; b=b*(1-snow)+sb*snow;
    hh = hh*(1-snow*0.7f) + snow*0.75f;
    int i=py*w+px; ht[i]=hh;
    alb[i*3]=(unsigned char)(clampf(r,0,1)*255); alb[i*3+1]=(unsigned char)(clampf(g,0,1)*255); alb[i*3+2]=(unsigned char)(clampf(b,0,1)*255);
  }
  float k=3.2f;
  for(int py=0;py<h;py++) for(int px=0;px<w;px++){
    int xl=px>0?px-1:px, xr=px<w-1?px+1:px, yu=py>0?py-1:py, yd=py<h-1?py+1:py;
    float dx=(ht[py*w+xr]-ht[py*w+xl])*k, dy=(ht[yd*w+px]-ht[yu*w+px])*k;
    float nx=-dx, ny=dy, nz=1; float l=sqrtf(nx*nx+ny*ny+nz*nz); nx/=l; ny/=l; nz/=l;
    int i=py*w+px; nrm[i*3]=(unsigned char)((nx*0.5f+0.5f)*255); nrm[i*3+1]=(unsigned char)((ny*0.5f+0.5f)*255); nrm[i*3+2]=(unsigned char)((nz*0.5f+0.5f)*255);
  }
  FILE*f=fopen("floor_albedo.ppm","wb"); fprintf(f,"P6 %d %d 255\n",w,h); fwrite(alb,1,w*h*3,f); fclose(f);
  f=fopen("floor_normal.ppm","wb"); fprintf(f,"P6 %d %d 255\n",w,h); fwrite(nrm,1,w*h*3,f); fclose(f);
  return 0; }
