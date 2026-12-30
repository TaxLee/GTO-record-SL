SRC=$(wildcard src/*.cpp src/compairer/*.cpp src/nodes/*.cpp src/ranges/*.cpp src/runtime/*.cpp src/solver/*.cpp src/tools/*.cpp src/trainable/*.cpp ext/fmt/src/format.cc)
OBJS=$(addsuffix .o,$(basename $(SRC)))
CXXFLAGS=-std=c++17 -O2 -fopenmp -Iinclude -Iext/fmt/include -include cstdint -include limits -include algorithm -include string -include cstring
console_solver: $(OBJS)
	ar rcs libTexasSolver.a $(filter-out src/console.o,$^)
	$(CXX) -fopenmp -o $@ src/console.o libTexasSolver.a
