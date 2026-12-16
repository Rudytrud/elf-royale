// Tileable ashlar castle-wall stone (albedo + normal), 512x512, 5 courses x 3 blocks with jittered joints.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
static unsigned hsh(int x,int y,int s){ unsigned h=(unsigned)(x*374761393+y*668265263+s*982451653); h=(h^(h>>13))*1274126177u; return h^(h>>16); }
static float rnd(int x,int y,int s){ return (hsh(x,y,s)&0xffffff)/16777216.0f; }
static float vn(float x,float y,int s,int P){ int ix=floorf(x),iy=floorf(y); float fx=x-ix,fy=y-iy; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy);
  int x0=((ix%P)+P)%P,x1=(((ix+1)%P)+P)%P,y0=((iy%P)+P)%P,y1=(((iy+1)%P)+P)%P;
  float a=rnd(x0,y0,s),b=rnd(x1,y0,s),c=rnd(x0,y1,s),d=rnd(x1,y1,s); return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy; }
static float fbm(float x,float y,int s,int P){ float a=.5f,t=0; for(int i=0;i<4;i++){ t+=a*vn(x,y,s+i,P); x*=2; y*=2; P*=2; a*=.5f;} return t; }
static float cl(float v,float a,float b){return v<a?a:v>b?b:v;}
static float ss(float a,float b,float x){ float t=cl((x-a)/(b-a),0,1); return t*t*(3-2*t);}
int main(){ const int N=512, R=5, K=3; float *ht=malloc(N*N*4); unsigned char *al=malloc(N*N*3),*nm=malloc(N*N*3);
 for(int py=0;py<N;py++) for(int px=0;px<N;px++){
  float u=(px+.5f)/N, v=(py+.5f)/N; float y=v*R; int row=(int)floorf(y); float off=(row&1)?0.5f:0;
  float x=u*K-off; int k=(int)floorf(x);
  #define BND(kk) ((kk)+(rnd((((kk)%K)+K)%K,row,1)-0.5f)*0.35f)
  float b0=BND(k), b1=BND(k+1); if(x<b0){k--; b1=b0; b0=BND(k);} else if(x>b1){k++; b0=b1; b1=BND(k+1);}
  int kk=((k%K)+K)%K;
  float rh=(rnd(kk,row,2)-0.5f)*0.04f;
  float dx=fminf(x-b0,b1-x)/K*N/ (float)N * K, dy=fminf(y-row,row+1-y); // block-local distances (in block units)
  float ex=fminf(x-b0,b1-x)*1.0f/ (float)K * 3.0f, ey=dy/ (float)R * 5.0f; (void)dx;
  float e=fminf(fminf(x-b0,b1-x)*(N/(float)K), dy*(N/(float)R))/100.0f + (vn(u*24,v*24,9,24)-0.5f)*0.03f;  // distance to joint (~px/100)
  float st=ss(0.02f,0.06f,e);
  float chip=fbm(u*16,v*16,3,16);
  float h=st*(0.6f+0.4f*sqrtf(cl((e-0.02f)/0.18f,0,1))) + (chip-0.5f)*0.25f*st + rh;
  float base=0.70f+0.10f*rnd(kk,row,4);
  float r=base*1.0f, g=base*0.985f, b=base*1.02f; if(rnd(kk,row,5)<0.2f){ r*=1.04f; b*=0.95f; }
  float sp=(fbm(u*40,v*40,7,40)-.5f)*0.10f; r+=sp; g+=sp; b+=sp;
  float ao=0.7f+0.3f*ss(0.0f,0.12f,e); r*=ao; g*=ao; b*=ao;
  r=r*st+0.52f*(1-st); g=g*st+0.53f*(1-st); b=b*st+0.58f*(1-st);
  float snow=(1-st)*0.35f*ss(0.45f,0.6f,fbm(u*8,v*8,11,8));   // frost in some joints
  r=r*(1-snow)+0.9f*snow; g=g*(1-snow)+0.93f*snow; b=b*(1-snow)+0.98f*snow;
  int i=py*N+px; ht[i]=h; al[i*3]=cl(r,0,1)*255; al[i*3+1]=cl(g,0,1)*255; al[i*3+2]=cl(b,0,1)*255; }
 for(int y=0;y<N;y++) for(int x=0;x<N;x++){ float dx=(ht[y*N+(x+1)%N]-ht[y*N+(x+N-1)%N])*4, dy=(ht[((y+1)%N)*N+x]-ht[((y+N-1)%N)*N+x])*4;
  float nx=-dx,ny=dy,nz=1,l=sqrtf(nx*nx+ny*ny+1); int i=y*N+x; nm[i*3]=(nx/l*.5f+.5f)*255; nm[i*3+1]=(ny/l*.5f+.5f)*255; nm[i*3+2]=(nz/l*.5f+.5f)*255; }
 FILE*f=fopen("wall_albedo.ppm","wb"); fprintf(f,"P6 %d %d 255\n",N,N); fwrite(al,1,N*N*3,f); fclose(f);
 f=fopen("wall_normal.ppm","wb"); fprintf(f,"P6 %d %d 255\n",N,N); fwrite(nm,1,N*N*3,f); fclose(f); return 0; }
